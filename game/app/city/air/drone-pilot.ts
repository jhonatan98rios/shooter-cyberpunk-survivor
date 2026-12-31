import { DRONES as D } from "../config/drones";
import type { DroneHack } from "../config/hacks";
import { clearShare, resolveCircle, roofUnder, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { angleDiff, randIn, turnToward } from "../core/math";
import { hasLineOfSight, type Nav, type Point, type Sight } from "../enemies/nav";

// One combat drone: where it flies, when it attacks, its health and its fall. It circles the player at a few metres,
// between the buildings, and comes along the roads while there is a building between them. Pure, so it is unit
// tested. Numbers: config/drones.ts.

export type DroneEvents = {
  shoot: () => void; // one bullet of a burst
  crash: () => void; // it hit the ground, or whoever it threw itself at: once
};

export type DroneSenses = {
  prey: Sight; // the player. y: of his eyes
  sees: boolean; // it has a clear line to him, and he is alive
  mayShoot: boolean; // there is a free turn: only asked before a burst
  others: readonly Point[]; // the drones around, itself may be among them
  rects: Rect[]; // buildings and fences
  foe?: P3 | null; // the enemy of the player that a hacked one goes for
  foeSeen?: boolean; // it has a clear line to that one
};

type P3 = { x: number; y: number; z: number };

// The nearest one in reach with no building on the way; null when there is none.
export function nearestFoe<T>(from: P3, foes: readonly T[], at: (t: T) => P3, rects: readonly Rect[]): T | null {
  let best: T | null = null;
  let bestD: number = D.foes;
  for (const f of foes) {
    const p = at(f);
    const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
    if (d > bestD || !hasLineOfSight(from, p, rects)) continue;
    best = f;
    bestD = d;
  }
  return best;
}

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
  state: "flying" | "ally" | "diving" | "falling" | "crashed" = "flying"; // ally and diving: hacked
  private nav: Nav;
  private rng: () => number;
  private hack: DroneHack | null = null;
  private hackT = 0; // s left as an ally, or s it has dived
  private goal: P3 | null = null; // what it dives at
  private height: number;
  private lift = 0; // m above that, to see over a house
  private distance: number;
  private angle: number; // around the player
  private way: 1 | -1;
  private time: number;
  private aimT = -1; // s until the first shot; < 0: not aiming
  private shots = 0; // left in the burst
  private gunT: number; // s until the next shot, or until it may aim again

  constructor(nav: Nav, at: Point, boost: { health: number; damage: number } = { health: 1, damage: 1 }, rng: () => number = Math.random) {
    this.nav = nav;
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
    this.y = groundAt(at.x, at.z) + D.start;
    this.vx = this.vz = this.vy = 0;
    this.aimT = -1;
    this.shots = 0;
  }

  get attacking() {
    return this.aimT >= 0 || this.shots > 0;
  }

  // In the air and in control of itself, whoever it fights for.
  get up() {
    return this.state === "flying" || this.state === "ally" || this.state === "diving";
  }

  // The player hacked it. foe: the enemy nearest to it.
  hijack(hack: DroneHack, foe: P3 | null) {
    if (this.state !== "flying") return;
    this.hack = hack;
    this.aimT = -1;
    this.shots = 0;
    this.gunT = 0;
    if (hack.ally > 0) {
      this.state = "ally";
      this.hackT = hack.ally;
      this.distance = randIn(D.ally.around, this.rng);
    } else this.dive(foe);
  }

  // Without an enemy, or with a hack that does not dive, it just falls.
  private dive(foe: P3 | null) {
    if (!foe || !this.hack?.dives) return this.drop();
    this.state = "diving";
    this.goal = { ...foe };
    this.hackT = 0;
    this.aimT = -1;
    this.shots = 0;
  }

  // Returns true when this killed it.
  takeDamage(amount: number): boolean {
    if (!this.up) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp > 0) return false;
    this.drop();
    return true;
  }

  // It loses control, whatever its health.
  drop() {
    if (!this.up) return;
    this.hp = 0;
    this.state = "falling";
    this.aimT = -1;
    this.shots = 0;
  }

  update(dt: number, s: DroneSenses, on: DroneEvents) {
    this.time += dt;
    if (this.state === "falling") this.fall(dt, s.rects, on);
    else if (this.state === "diving") this.plunge(dt, s, on);
    else if (this.state === "flying") {
      this.fly(dt, s);
      this.attack(dt, s, on);
    } else if (this.state === "ally") {
      const foe = s.foe ?? null;
      // with nobody to shoot at it stays with him
      const as = { ...s, prey: foe ?? s.prey, sees: !!foe && !!s.foeSeen, mayShoot: true };
      this.fly(dt, as);
      this.attack(dt, as, on);
      if ((this.hackT -= dt) <= 0) this.dive(foe);
    }
  }

  // What is in its way at this height: it flies over the roofs that are lower.
  private walls(rects: Rect[], margin: number = D.overRoof): Rect[] {
    return rects.filter((r) => r.top === undefined || r.top > this.y - margin);
  }

  private fly(dt: number, { prey, others, rects: all }: DroneSenses) {
    const rects = this.walls(all);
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
    // its height is over whatever he stands on, and never under a roof it is over
    let floor = Math.max(roofUnder(prey, 0.4, all, prey.y ?? 0), roofUnder(this, D.radius, all, this.y) - this.height + D.overRoof * 2);
    if (hasLineOfSight(this, prey, rects)) this.lift = Math.max(0, this.lift - D.climb * 0.5 * dt);
    else if (hasLineOfSight(this, prey, rects.filter((r) => r.top === undefined))) this.lift = Math.min(D.maxLift, this.lift + D.climb * dt); // only a house in between: over it
    else {
      const path = this.nav.findPath(this, prey);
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
    floor = floor + this.lift;
    const goalY = floor + this.height + Math.sin(this.time * D.bob.rate) * D.bob.size;
    this.y += clamp((goalY - this.y) * 2 * dt, -D.climb * dt, D.climb * dt);

    this.yaw = turnToward(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z), D.turnRate * dt);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const lean = (v: number) => clamp(v * D.tilt.perSpeed, -D.tilt.max, D.tilt.max);
    const ease = 1 - Math.exp(-D.tilt.rate * dt);
    this.pitch += (lean(this.vx * sin + this.vz * cos) - this.pitch) * ease;
    this.roll += (lean(this.vx * cos - this.vz * sin) - this.roll) * ease;
  }

  // Towards this speed, as fast as it can.
  private steer(wx: number, wz: number, dt: number, accel: number = D.accel) {
    const ax = wx - this.vx;
    const az = wz - this.vz;
    const a = Math.hypot(ax, az);
    const k = a > accel * dt ? (accel * dt) / a : 1;
    this.vx += ax * k;
    this.vz += az * k;
  }

  private move(dt: number, rects: Rect[], top: number = D.cruise) {
    const p = { x: this.x + this.vx * dt, z: this.z + this.vz * dt };
    if (resolveCircle(p, D.radius, rects) && dt > 0) {
      this.vx = (p.x - this.x) / dt;
      this.vz = (p.z - this.z) / dt;
      const v = Math.hypot(this.vx, this.vz);
      if (v > top) {
        this.vx *= top / v;
        this.vz *= top / v;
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
    } else if (ready && mayShoot && this.gunT <= 0 && Math.abs(angleDiff(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z))) < 0.3) this.aimT = this.state === "ally" ? D.ally.aim : G.aim;
  }

  // Straight at its enemy, or at where that one was last.
  private plunge(dt: number, s: DroneSenses, on: DroneEvents) {
    const V = D.dive;
    if (s.foe) this.goal = { ...s.foe };
    const goal = this.goal!;
    const [dx, dy, dz] = [goal.x - this.x, goal.y - this.y, goal.z - this.z];
    const d = Math.hypot(dx, dy, dz);
    this.hackT += dt;
    const k = d > 0 ? V.speed / d : 0;
    this.steer(dx * k, dz * k, dt, V.accel);
    this.vy += clamp(dy * k - this.vy, -V.accel * dt, V.accel * dt);
    const free = { x: this.x + this.vx * dt, z: this.z + this.vz * dt };
    this.move(dt, this.walls(s.rects), V.speed);
    this.y += this.vy * dt;
    this.yaw = turnToward(this.yaw, Math.atan2(dx, dz), D.turnRate * 2 * dt);
    this.pitch += (0.9 - this.pitch) * (1 - Math.exp(-D.tilt.rate * dt));
    const ground = groundAt(this.x, this.z) + D.fall.ground;
    const wall = Math.hypot(free.x - this.x, free.z - this.z) > 0.01;
    // the step may jump past it: near enough is the closest point of the step
    const near = d <= V.hit + V.speed * dt;
    if (!near && !wall && this.y > ground && this.hackT < V.maxTime) return;
    this.y = Math.max(this.y, ground);
    this.hp = 0;
    this.state = "crashed";
    on.crash();
  }

  private rest() {
    this.shots = 0;
    this.aimT = -1;
    this.gunT = randIn(this.state === "ally" ? D.ally.rest : D.gun.rest, this.rng);
  }

  private fall(dt: number, rects: Rect[], on: DroneEvents) {
    const F = D.fall;
    this.vy -= F.gravity * dt;
    const k = Math.exp(-F.drag * dt);
    this.vx *= k;
    this.vz *= k;
    this.move(dt, this.walls(rects, 0));
    const ground = F.ground + roofUnder(this, D.radius, rects, this.y);
    this.y += this.vy * dt;
    this.yaw += F.spin * this.way * dt;
    this.roll += F.spin * 0.4 * this.way * dt;
    if (this.y > ground) return;
    this.y = ground;
    this.state = "crashed";
    on.crash();
  }
}
