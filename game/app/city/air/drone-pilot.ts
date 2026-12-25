import { DRONES as D } from "../config/drones";
import { clearShare, resolveCircle, type Rect } from "../core/collision";
import { angleDiff, randIn, turnToward } from "../core/math";
import { findPath, hasLineOfSight, type Point } from "../enemies/nav";

// One combat drone: where it flies, when it attacks, its health and its fall. It circles the player at a few metres,
// between the buildings, and comes along the roads while there is a building between them. Pure, so it is unit
// tested. Numbers: config/drones.ts.

export type DroneEvents = {
  shoot: () => void; // one bullet of a burst
  crash: () => void; // it hit the ground: once
};

export type DroneSenses = {
  prey: Point; // the player
  sees: boolean; // it has a clear line to him, and he is alive
  mayShoot: boolean; // there is a free turn: only asked before a burst
  others: readonly Point[]; // the drones around, itself may be among them
  rects: Rect[]; // buildings and fences
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class DronePilot {
  x = 0;
  y: number = D.start;
  z = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  yaw = 0;
  pitch = 0; // nose down is positive
  roll = 0;
  hp: number;
  readonly maxHp: number;
  readonly damage: number; // multiplies what its gun does
  state: "flying" | "falling" | "crashed" = "flying";
  private rng: () => number;
  private height: number;
  private distance: number;
  private angle: number; // around the player
  private way: 1 | -1;
  private time: number;
  private aimT = -1; // s until the first shot; < 0: not aiming
  private shots = 0; // left in the burst
  private gunT: number; // s until the next shot, or until it may aim again

  constructor(at: Point, boost: { health: number; damage: number } = { health: 1, damage: 1 }, rng: () => number = Math.random) {
    this.rng = rng;
    this.maxHp = this.hp = D.health * boost.health;
    this.damage = boost.damage;
    this.height = randIn(D.height, rng);
    this.distance = randIn(D.around, rng);
    this.angle = rng() * Math.PI * 2;
    this.way = rng() < 0.5 ? 1 : -1;
    this.time = rng() * 10;
    this.gunT = randIn(D.gun.rest, rng);
    this.place(at);
  }

  // Somewhere else, high up, at a stand.
  place(at: Point) {
    this.x = at.x;
    this.z = at.z;
    this.y = D.start;
    this.vx = this.vz = this.vy = 0;
    this.aimT = -1;
    this.shots = 0;
  }

  get attacking() {
    return this.aimT >= 0 || this.shots > 0;
  }

  // Returns true when this killed it.
  takeDamage(amount: number): boolean {
    if (this.state !== "flying") return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp > 0) return false;
    this.drop();
    return true;
  }

  // It loses control, whatever its health.
  drop() {
    if (this.state !== "flying") return;
    this.hp = 0;
    this.state = "falling";
    this.aimT = -1;
    this.shots = 0;
  }

  update(dt: number, s: DroneSenses, on: DroneEvents) {
    this.time += dt;
    if (this.state === "falling") this.fall(dt, s.rects, on);
    if (this.state !== "flying") return;
    this.fly(dt, s);
    this.attack(dt, s, on);
  }

  private fly(dt: number, { prey, others, rects }: DroneSenses) {
    this.angle += this.way * D.orbit * dt;
    let goal = { x: prey.x + Math.sin(this.angle) * this.distance, z: prey.z + Math.cos(this.angle) * this.distance };
    // a wall on that side of him: nearer to him
    const share = clearShare(prey, goal, rects);
    if (share < 1) {
      const k = Math.max(0, share - D.radius / this.distance - 0.05);
      goal = { x: prey.x + (goal.x - prey.x) * k, z: prey.z + (goal.z - prey.z) * k };
      this.angle += this.way * D.orbit * 2 * dt; // and quickly on
    }
    let near = 0; // m from the goal it may slow down in
    if (!hasLineOfSight(this, prey, rects)) {
      const path = findPath(this, prey);
      const next = path.find((n) => Math.hypot(n.x - this.x, n.z - this.z) > D.nodeRadius);
      if (next) {
        goal = next;
        near = D.nodeRadius;
      }
    }
    const dx = goal.x - this.x;
    const dz = goal.z - this.z;
    const d = Math.hypot(dx, dz);
    const speed = Math.min(D.cruise, Math.max(d, near) * 1.6);
    let wx = d > 0 ? (dx / d) * speed : 0;
    let wz = d > 0 ? (dz / d) * speed : 0;
    for (const o of others) {
      const ox = this.x - o.x;
      const oz = this.z - o.z;
      const gap = Math.hypot(ox, oz);
      if (o === this || gap >= D.apart || gap === 0) continue;
      const push = (1 - gap / D.apart) * D.cruise;
      wx += (ox / gap) * push;
      wz += (oz / gap) * push;
    }
    this.steer(wx, wz, dt);
    this.move(dt, rects);
    const goalY = this.height + Math.sin(this.time * D.bob.rate) * D.bob.size;
    this.y += clamp((goalY - this.y) * 2 * dt, -D.climb * dt, D.climb * dt);

    this.yaw = turnToward(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z), D.turnRate * dt);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const lean = (v: number) => clamp(v * D.tilt.perSpeed, -D.tilt.max, D.tilt.max);
    const ease = 1 - Math.exp(-D.tilt.rate * dt);
    this.pitch += (lean(this.vx * sin + this.vz * cos) - this.pitch) * ease;
    this.roll += (lean(this.vx * cos - this.vz * sin) - this.roll) * ease;
  }

  // Towards this speed, as fast as it can.
  private steer(wx: number, wz: number, dt: number) {
    const ax = wx - this.vx;
    const az = wz - this.vz;
    const a = Math.hypot(ax, az);
    const k = a > D.accel * dt ? (D.accel * dt) / a : 1;
    this.vx += ax * k;
    this.vz += az * k;
  }

  private move(dt: number, rects: Rect[]) {
    const p = { x: this.x + this.vx * dt, z: this.z + this.vz * dt };
    if (resolveCircle(p, D.radius, rects) && dt > 0) {
      this.vx = (p.x - this.x) / dt;
      this.vz = (p.z - this.z) / dt;
      const v = Math.hypot(this.vx, this.vz);
      if (v > D.cruise) {
        this.vx *= D.cruise / v;
        this.vz *= D.cruise / v;
      }
    }
    this.x = p.x;
    this.z = p.z;
  }

  private attack(dt: number, { prey, sees, mayShoot }: DroneSenses, on: DroneEvents) {
    const G = D.gun;
    const ready = sees && Math.hypot(prey.x - this.x, prey.z - this.z) < D.reach;
    this.gunT -= dt;
    if (this.shots > 0) {
      if (!ready) this.rest();
      else if (this.gunT <= 0) {
        on.shoot();
        this.gunT = G.interval;
        if (--this.shots === 0) this.rest();
      }
    } else if (this.aimT >= 0) {
      if (!ready) this.rest();
      else if ((this.aimT -= dt) < 0) {
        this.shots = G.shots;
        this.gunT = 0;
      }
    } else if (ready && mayShoot && this.gunT <= 0 && Math.abs(angleDiff(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z))) < 0.3) this.aimT = G.aim;
  }

  private rest() {
    this.shots = 0;
    this.aimT = -1;
    this.gunT = randIn(D.gun.rest, this.rng);
  }

  private fall(dt: number, rects: Rect[], on: DroneEvents) {
    const F = D.fall;
    this.vy -= F.gravity * dt;
    const k = Math.exp(-F.drag * dt);
    this.vx *= k;
    this.vz *= k;
    this.move(dt, rects);
    this.y += this.vy * dt;
    this.yaw += F.spin * this.way * dt;
    this.roll += F.spin * 0.4 * this.way * dt;
    if (this.y > F.ground) return;
    this.y = F.ground;
    this.state = "crashed";
    on.crash();
  }
}
