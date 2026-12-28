import { HELICOPTER as H } from "../config/helicopter";
import { angleDiff, randIn, turnToward } from "../core/math";
import { findPath, NAV_NODES, pathLength, type Point } from "../enemies/nav";
import { nearestRoad, ROADS } from "../maps/downtown/plan";

// One attack helicopter: where it flies, when it attacks, its health and its fall. It stays over the roads, goes back
// and forth along the player's road at a distance and now and then flies over him to his other side. When he turns a
// corner it follows through the junction. Pure, so it is unit tested. Numbers: config/helicopter.ts.

export type Prey = { x: number; z: number; vx: number; vz: number; alive: boolean };

// What it does; the caller shows it.
export type PilotEvents = {
  shoot: () => void; // one bullet of a burst
  rocket: (pod: number, at: Point) => void; // one is on its way to this point on the ground
  crash: () => void; // it hit the ground: once
};

type Road = ReturnType<typeof nearestRoad>;
const along = (r: Road, p: Point) => (r.axis === "x" ? p.x : p.z);
const across = (r: Road, p: Point) => (r.axis === "x" ? p.z : p.x) - r.centre;
const same = (a: Road, b: Road) => a.axis === b.axis && a.centre === b.centre && a.min === b.min;
const halfOf = (r: Road) => ROADS.find((q) => same(q, r))!.half;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// The junction it comes from: about H.arrival.path away from him by road.
export function arrivalPoint(target: Point): Point {
  const off = (n: Point) => Math.abs(pathLength(target, n) - H.arrival.path);
  return NAV_NODES.reduce((a, b) => (off(b) < off(a) ? b : a));
}

export class Pilot {
  x: number;
  z: number;
  y: number = H.arrival.altitude;
  vx = 0;
  vz = 0;
  yaw: number;
  pitch = 0; // nose down is positive
  roll = 0;
  hp: number;
  readonly maxHp: number;
  readonly damage: number; // multiplies what its weapons do
  state: "flying" | "falling" | "crashed" = "flying";
  arriving = true; // not over the player's road yet
  private rng: () => number;
  private road: Road; // the one the player is on
  private path: Point[]; // junctions still ahead
  private side: 1 | -1;
  private passT: number;
  private time = 0;
  private vy = 0;
  private spin = 0;
  // attacks
  private aimT = -1; // < 0: not aiming
  private shots = 0; // left in the burst
  private gunT = 0; // s until the next shot, or until it may aim again
  private rocketT: number = H.rockets.first;
  private second: { t: number; at: Point } | null = null;

  constructor(target: Point, boost: { health: number; damage: number }, rng: () => number = Math.random) {
    this.rng = rng;
    this.maxHp = this.hp = H.health * boost.health;
    this.damage = boost.damage;
    ({ x: this.x, z: this.z } = arrivalPoint(target));
    this.yaw = Math.atan2(target.x - this.x, target.z - this.z);
    this.road = nearestRoad(target.x, target.z);
    this.path = findPath(this, target);
    this.side = along(this.road, this) >= along(this.road, target) ? 1 : -1;
    this.passT = randIn(H.passEvery, rng);
  }

  get aiming() {
    return this.aimT >= 0 || this.shots > 0;
  }

  // Returns true when this killed it.
  takeDamage(amount: number): boolean {
    if (this.state !== "flying") return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp > 0) return false;
    this.state = "falling";
    this.aimT = -1;
    this.shots = 0;
    this.second = null;
    return true;
  }

  // sees: it has a clear line to the player.
  update(dt: number, prey: Prey, sees: boolean, on: PilotEvents) {
    this.time += dt;
    if (this.state === "falling") this.fall(dt, on);
    if (this.state !== "flying") return;
    this.fly(dt, prey);
    this.attack(dt, prey, sees && prey.alive && Math.hypot(prey.x - this.x, prey.z - this.z) < H.reach, on);
  }

  private fly(dt: number, prey: Prey) {
    // Which road he is on. At a junction he is on two: the one it already follows counts.
    if (Math.abs(across(this.road, prey)) > halfOf(this.road) + 6 || along(this.road, prey) < this.road.min - 12 || along(this.road, prey) > this.road.max + 12) {
      const next = nearestRoad(prey.x, prey.z);
      if (!same(next, this.road)) {
        this.road = next;
        this.path = same(nearestRoad(this.x, this.z), next) ? [] : findPath(this, prey);
        const from = this.path.at(-1) ?? this;
        this.side = along(next, from) >= along(next, prey) ? 1 : -1; // it stays on the side it comes from
      }
    }
    if (this.path.length && Math.hypot(this.path[0].x - this.x, this.path[0].z - this.z) < H.nodeRadius) this.path.shift();
    const goal = this.path[0] ?? this.station(dt, prey);
    if (!this.path.length && Math.hypot(prey.x - this.x, prey.z - this.z) < H.reach) this.arriving = false;

    const dx = goal.x - this.x;
    const dz = goal.z - this.z;
    const d = Math.hypot(dx, dz);
    const speed = Math.min(H.cruise, Math.max(d, this.path.length ? H.nodeRadius : 0) * H.slowing);
    let ax = (d > 0 ? (dx / d) * speed : 0) - this.vx;
    let az = (d > 0 ? (dz / d) * speed : 0) - this.vz;
    const a = Math.hypot(ax, az);
    const k = a > H.accel * dt ? (H.accel * dt) / a : 1;
    ax *= k;
    az *= k;
    this.vx += ax;
    this.vz += az;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += clamp(H.altitude - this.y, -H.climb * dt, H.climb * dt);

    const toPrey = Math.atan2(prey.x - this.x, prey.z - this.z);
    const heading = this.path.length ? Math.atan2(this.vx, this.vz) : this.aiming || this.second ? toPrey : toPrey + H.broadside * this.side;
    this.yaw = turnToward(this.yaw, heading, H.turnRate * dt);
    // it leans the way it goes and the way it speeds up
    const T = H.tilt;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const lean = (v: number, acc: number) => clamp(v * T.perSpeed + (acc / dt) * T.perAccel, -T.max, T.max);
    const ease = 1 - Math.exp(-T.rate * dt);
    this.pitch += (lean(this.vx * sin + this.vz * cos, ax * sin + az * cos) - this.pitch) * ease;
    this.roll += (lean(this.vx * cos - this.vz * sin, ax * cos - az * sin) - this.roll) * ease;
  }

  // Where it wants to be over his road right now.
  private station(dt: number, prey: Prey): Point {
    const r = this.road;
    const at = clamp(along(r, prey), r.min, r.max);
    const room = (side: number) => (side > 0 ? r.max - at : at - r.min);
    if ((this.passT -= dt) <= 0) {
      this.passT = randIn(H.passEvery, this.rng);
      if (room(-this.side) >= H.minRange) this.side = this.side > 0 ? -1 : 1;
    }
    if (room(this.side) < H.minRange && room(-this.side) > room(this.side)) this.side = this.side > 0 ? -1 : 1;
    const [near, far] = H.range;
    const range = (near + far) / 2 + ((far - near) / 2) * Math.sin(this.time * 0.5);
    const p = clamp(at + this.side * range, r.min, r.max);
    const q = r.centre + halfOf(r) * H.sway * Math.sin(this.time * 0.37);
    return r.axis === "x" ? { x: p, z: q } : { x: q, z: p };
  }

  private attack(dt: number, prey: Prey, sees: boolean, on: PilotEvents) {
    const G = H.gun;
    const R = H.rockets;
    this.gunT -= dt;
    if (!this.arriving) this.rocketT -= dt;

    if (this.shots > 0) {
      while (this.shots > 0 && this.gunT <= 0) {
        this.shots--;
        this.gunT += this.shots > 0 ? G.interval : G.rest;
        if (sees) on.shoot(); // the rest of a burst is lost when he gets behind something
      }
    } else if (this.aimT >= 0) {
      if (!sees) {
        this.aimT = -1;
        this.gunT = G.lost;
      } else if ((this.aimT += dt) >= G.aim && Math.abs(angleDiff(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z))) < 0.5) {
        this.aimT = -1;
        this.shots = G.shots;
        this.gunT = 0;
      }
    } else if (sees && this.gunT <= 0 && !this.second) this.aimT = 0;

    if (this.second && (this.second.t -= dt) <= 0) {
      on.rocket(1, this.second.at);
      this.second = null;
    }
    if (sees && !this.aiming && !this.second && this.rocketT <= 0) {
      this.rocketT = R.every;
      on.rocket(0, { x: prey.x, z: prey.z });
      this.second = { t: R.gap, at: { x: prey.x + prey.vx * R.lead, z: prey.z + prey.vz * R.lead } };
    }
  }

  private fall(dt: number, on: PilotEvents) {
    const F = H.fall;
    this.vy -= F.gravity * dt;
    this.vx -= this.vx * F.drag * dt;
    this.vz -= this.vz * F.drag * dt;
    this.spin += (F.spin - this.spin) * (1 - Math.exp(-1.5 * dt));
    this.yaw += this.spin * dt;
    this.pitch += (0.45 - this.pitch) * (1 - Math.exp(-dt));
    this.roll += (0.5 - this.roll) * (1 - Math.exp(-dt));
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    if (this.y > H.crash.height) return;
    this.y = H.crash.height;
    this.state = "crashed";
    on.crash();
  }
}
