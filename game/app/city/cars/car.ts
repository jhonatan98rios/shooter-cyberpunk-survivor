import { CARS, type CarType } from "../config/cars";
import { resolveCircle, type Rect } from "../core/collision";
import type { HitResult } from "../core/hits";

// One car: where it is, how it drives and its health. No Three.js here: fleet.ts draws it.
// Driving is an arcade model: the pedals act along the car, the front wheels turn it, and the part of the
// velocity that points sideways dies out with the grip (less with the handbrake: it slides).

export type Pedals = { throttle: number; steer: number; handbrake: boolean }; // throttle -1..1 (brake, then reverse), steer -1..1 (right)
export type Pose = { x: number; z: number; yaw: number }; // yaw 0 faces +Z

type P = { x: number; z: number };
const PARKED: Pedals = { throttle: 0, steer: 0, handbrake: true };
const STEP = 1 / 60; // s: at full speed about half a metre, so a car never jumps through a fence

const STRIDE = 0.4; // m: how far a person may have walked into the car in one frame

// Health someone loses when a car hits him at `speed` (m/s); 0 when it only pushes him.
export function runOverDamage(speed: number): number {
  const { minSpeed, damage } = CARS.runOver;
  return speed < minSpeed ? 0 : damage * speed * speed;
}

export class Car {
  readonly type: CarType;
  readonly home: Pose;
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0; // m/s
  vz = 0;
  steer = 0; // rad, angle of the front wheels; positive is right
  spin = 0; // rad the wheels have rolled
  hp = 0;
  private exploded = false;

  constructor(type: CarType, home: Pose) {
    this.type = type;
    this.home = home;
    this.reset();
  }

  // Back to its parking place, as new.
  reset() {
    Object.assign(this, this.home);
    this.vx = this.vz = this.steer = this.spin = 0;
    this.hp = this.type.health;
    this.exploded = false;
  }

  get broken() {
    return this.hp <= 0;
  }

  // m/s along the car, negative in reverse.
  get speed() {
    return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
  }

  get moving() {
    return this.vx !== 0 || this.vz !== 0;
  }

  // Null if it was already broken.
  takeDamage(amount: number): HitResult | null {
    if (this.broken) return null;
    this.hp = Math.max(0, this.hp - amount);
    return { head: false, killed: this.broken };
  }

  // True once after it breaks: it is time to blow up.
  explode(): boolean {
    if (!this.broken || this.exploded) return false;
    this.exploded = true;
    return true;
  }

  // pedals: null with nobody at the wheel. others: cars it can hit.
  update(dt: number, pedals: Pedals | null, rects: Rect[], others: readonly Car[] = []) {
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    for (let i = 0; i < n; i++) {
      this.drive(dt / n, this.broken || !pedals ? PARKED : pedals);
      this.collide(dt / n, rects, others);
    }
  }

  private drive(dt: number, { throttle, steer, handbrake }: Pedals) {
    const t = this.type;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let v = this.speed;
    let side = this.vx * cos - this.vz * sin; // towards the car's left

    const toZero = (by: number) => Math.sign(v) * Math.max(0, Math.abs(v) - by * dt);
    if (throttle * v < 0) v = toZero(t.brake * Math.abs(throttle)); // against the movement: brake
    else if (throttle > 0) v = Math.max(v, Math.min(t.maxSpeed, v + t.accel * throttle * (1 - v / t.maxSpeed) * dt));
    else if (throttle < 0) v = Math.min(v, Math.max(-t.reverseSpeed, v + t.accel * throttle * dt));
    else v = toZero(t.coast);
    if (handbrake) v = toZero(t.brake * 0.4);
    side *= Math.exp(-(handbrake ? t.grip.handbrake : t.grip.road) * dt);
    if (Math.abs(side) < 0.02) side = 0;

    this.vx = sin * v + cos * side;
    this.vz = cos * v - sin * side;

    const fast = Math.min(1, Math.abs(v) / t.maxSpeed);
    const limit = t.steer.atSpeed + (t.steer.max - t.steer.atSpeed) * (1 - fast) ** 2;
    this.steer += (steer * limit - this.steer) * (1 - Math.exp(-t.steer.rate * dt));
    this.yaw -= (v / t.wheelbase) * Math.tan(this.steer) * (handbrake ? 1.5 : 1) * dt;
    this.spin += (v / t.wheelRadius) * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  }

  // Three circles along the body, which together cover it.
  private circles(): (P & { r: number; along: number })[] {
    const r = this.type.half.x;
    const reach = this.type.half.z - r;
    return [reach, 0, -reach].map((along) => ({ x: this.x + Math.sin(this.yaw) * along, z: this.z + Math.cos(this.yaw) * along, r, along }));
  }

  // Out of walls and other cars. Scraping along one turns the car parallel to it, or the wheels would keep pushing
  // into it and the car would stick.
  private collide(dt: number, rects: Rect[], others: readonly Car[]) {
    const near = others.filter((o) => o !== this && Math.hypot(o.x - this.x, o.z - this.z) < 2 * this.type.half.z + 1);
    for (const c of this.circles()) {
      const q = { x: c.x, z: c.z };
      resolveCircle(q, c.r, rects);
      for (const o of near) {
        for (const b of o.circles()) {
          const dx = q.x - b.x;
          const dz = q.z - b.z;
          const d = Math.hypot(dx, dz);
          if (d >= c.r + b.r || d < 1e-6) continue;
          q.x = b.x + (dx / d) * (c.r + b.r);
          q.z = b.z + (dz / d) * (c.r + b.r);
        }
      }
      const px = q.x - c.x;
      const pz = q.z - c.z;
      const push = Math.hypot(px, pz);
      if (push < 1e-6) continue;
      this.x += px;
      this.z += pz;
      const sideways = (px * Math.cos(this.yaw) - pz * Math.sin(this.yaw)) / push; // of the push, -1..1; near 0 is head-on
      if (c.along * this.speed > 0 && Math.abs(sideways) > 0.25) this.yaw += Math.sign(sideways * c.along) * Math.min(this.type.scrapeTurn * dt, Math.acos(Math.min(1, Math.abs(sideways))));
      const into = (this.vx * px + this.vz * pz) / push; // negative: towards what it hit
      if (into < 0) {
        this.vx -= (px / push) * into;
        this.vz -= (pz / push) * into;
      }
    }
  }

  // The point in the car's own axes: x to its left, z ahead.
  toLocal(p: P): P {
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
  }

  toWorld(l: P): P {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return { x: this.x + l.x * cos + l.z * sin, z: this.z - l.x * sin + l.z * cos };
  }

  // m from the bodywork to a point on the ground, 0 inside.
  distanceTo(p: P): number {
    const l = this.toLocal(p);
    return Math.hypot(Math.max(0, Math.abs(l.x) - this.type.half.x), Math.max(0, Math.abs(l.z) - this.type.half.z));
  }

  // m/s at which the bodywork ran into a person during the last dt seconds; 0 if it did not. Looks back along
  // the car's movement for the side that reached him: a passing car does not hurt someone who walks into its door.
  impact(p: P, r: number, dt: number): number {
    if (!this.moving) return 0;
    const l = this.toLocal(p);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const sides = [
      { at: l.x, half: this.type.half.x + r, v: this.vx * cos - this.vz * sin },
      { at: l.z, half: this.type.half.z + r, v: this.speed },
    ];
    if (sides.some((s) => Math.abs(s.at) >= s.half)) return 0;
    const [first] = sides
      .filter((s) => s.v !== 0)
      .map((s) => ({ depth: s.half - s.at * Math.sign(s.v), v: Math.abs(s.v) }))
      .sort((a, b) => a.depth / a.v - b.depth / b.v);
    return first.depth <= first.v * dt + STRIDE ? first.v : 0;
  }

  // m/s of the shove a person gets when this car hits him: a bit faster than the car, so he flies ahead of it, and
  // out towards the side he was on.
  shove(p: P): P {
    const speed = Math.hypot(this.vx, this.vz);
    if (speed === 0) return { x: 0, z: 0 };
    const { ahead, side } = CARS.runOver.push;
    const off = ((p.x - this.x) * this.vz - (p.z - this.z) * this.vx) / speed; // m from the line the car moves along
    return { x: this.vx * ahead + this.vz * off * side, z: this.vz * ahead - this.vx * off * side };
  }

  // Pushes a person out of the bodywork; true if he was touching it. slide (m): also moves him this far along
  // the side he ran into, towards its nearer corner, so someone who only walks straight ahead gets around.
  pushOut(p: P, r: number, slide = 0): boolean {
    const { x: hx, z: hz } = this.type.half;
    if (Math.hypot(p.x - this.x, p.z - this.z) > hx + hz + r) return false;
    const l = this.toLocal(p);
    const before = { ...l };
    if (!resolveCircle(l, r, [{ x0: -hx, x1: hx, z0: -hz, z1: hz }])) return false;
    if (Math.abs(l.x - before.x) > Math.abs(l.z - before.z)) l.z += l.z < 0 ? -slide : slide;
    else if (Math.abs(before.x) < hx) l.x += l.x < 0 ? -slide : slide;
    Object.assign(p, this.toWorld(l));
    return true;
  }
}
