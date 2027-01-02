import { CARS, CRASH, type CarType } from "../config/cars";
import { resolveCircle, type Rect } from "../core/collision";
import type { HitResult } from "../core/hits";

// One car: where it is, how it drives and its health. No Three.js here: fleet.ts draws it.
// Driving is an arcade model: the pedals act along the car, the front wheels turn it, and the part of the
// velocity that points sideways dies out with the grip (less with the handbrake: it slides).

// throttle -1..1 (brake, then reverse), steer -1..1 (right). fullLock: the wheels turn as far at speed as standing still
export type Pedals = { throttle: number; steer: number; handbrake: boolean; fullLock?: boolean };
export type Pose = { x: number; z: number; yaw: number }; // yaw 0 faces +Z

export type Look = { skin: number; load: boolean }; // skin 0: the colour of the model, 1..: of CarType.skins. load: carries it

type P = { x: number; z: number };
const PARKED: Pedals = { throttle: 0, steer: 0, handbrake: true };
const STRIDE = 0.4; // m: how far a person may have walked into the car in one frame

// Health someone loses when a car hits him at `speed` (m/s); 0 when it only pushes him.
export function runOverDamage(speed: number): number {
  const { minSpeed, damage } = CARS.runOver;
  return speed < minSpeed ? 0 : damage * speed * speed;
}

export class Car {
  readonly type: CarType;
  readonly home: Pose;
  readonly look: Look;
  readonly hitbox: CarType["hitbox"]; // with its load
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0; // m/s
  vz = 0;
  steer = 0; // rad, angle of the front wheels; positive is right
  spin = 0; // rad the wheels have rolled
  yawRate = 0; // rad/s a crash spins it at, on top of the steering
  loose = 0; // s left with little grip after a crash
  hp = 0;
  lean = 0; // rad, positive to its left (cars/bike.ts)
  lying = false; // on its side on the ground: nothing runs into it
  airborne = false;
  lift = 0; // m/s, up
  occupied = false; // somebody else is in it: the player cannot steal it
  private exploded = false;

  constructor(type: CarType, home: Pose, look: Look = { skin: 0, load: false }) {
    this.type = type;
    this.home = home;
    this.look = look;
    this.hitbox = look.load && type.load ? [...type.hitbox, type.load] : type.hitbox;
    this.reset();
  }

  // Back to its parking place, as new.
  reset() {
    Object.assign(this, this.home);
    this.vx = this.vz = this.steer = this.spin = this.yawRate = this.loose = this.lean = this.lift = 0;
    this.lying = this.airborne = false;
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
    return this.vx !== 0 || this.vz !== 0 || this.yawRate !== 0;
  }

  // kg m²: how hard it is to spin, as a solid box.
  get inertia() {
    const { x, z } = this.type.half;
    return this.type.inertia ?? (this.type.mass * (x * x + z * z)) / 3;
  }

  // m/s of the point of the car that is at p.
  velocityAt(p: P): P {
    return { x: this.vx + this.yawRate * (p.z - this.z), z: this.vz - this.yawRate * (p.x - this.x) };
  }

  // A blow of (jx, jz) kg m/s at p.
  hit(p: P, jx: number, jz: number) {
    this.vx += jx / this.type.mass;
    this.vz += jz / this.type.mass;
    this.yawRate += ((p.z - this.z) * jx - (p.x - this.x) * jz) / this.inertia;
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

  // One short step (motion.ts). pedals: null with nobody at the wheel.
  drive(dt: number, pedals: Pedals | null) {
    if (this.airborne) { // no wheel on the ground
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      return;
    }
    const { throttle, steer, handbrake, fullLock } = this.broken || this.lying || !pedals ? PARKED : pedals;
    const t = this.type;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let v = this.speed;
    let side = this.vx * cos - this.vz * sin; // towards the car's left

    const slower = (u: number, by: number) => Math.sign(u) * Math.max(0, Math.abs(u) - by * dt);
    const toZero = (by: number) => slower(v, by);
    if (throttle * v < 0) v = toZero(t.brake * Math.abs(throttle)); // against the movement: brake
    else if (throttle > 0) v = Math.max(v, Math.min(t.maxSpeed, v + t.accel * throttle * (1 - v / t.maxSpeed) * dt));
    else if (throttle < 0) v = Math.min(v, Math.max(-t.reverseSpeed, v + t.accel * throttle * dt));
    else v = toZero(t.coast);
    if (handbrake) v = toZero(t.brake * 0.4);
    const slip = handbrake ? 1 : this.loose / CRASH.loose.time; // after a crash the grip comes back little by little
    side *= Math.exp(-(t.grip.road + (t.grip.handbrake - t.grip.road) * slip) * dt);
    if (this.lying) side = slower(side, t.brake * 0.4); // it scrapes along whichever way it lies
    this.loose = Math.max(0, this.loose - dt);
    if (Math.abs(side) < 0.02) side = 0;

    this.vx = sin * v + cos * side;
    this.vz = cos * v - sin * side;

    const fast = Math.min(1, Math.abs(v) / t.maxSpeed);
    const limit = fullLock ? t.steer.max : t.steer.atSpeed + (t.steer.max - t.steer.atSpeed) * (1 - fast) ** 2;
    this.steer += (steer * limit - this.steer) * (1 - Math.exp(-t.steer.rate * dt));
    this.yaw -= (v / t.wheelbase) * Math.tan(this.steer) * (handbrake ? 1.5 : 1) * dt;
    this.yaw += this.yawRate * dt;
    this.yawRate *= Math.exp(-CRASH.spinFade * dt);
    if (Math.abs(this.yawRate) < 0.02) this.yawRate = 0;
    this.spin += (v / t.wheelRadius) * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  }

  // Three circles along the body, which together cover it.
  circles(): (P & { r: number; along: number })[] {
    const r = this.type.half.x;
    const reach = this.type.half.z - r;
    return [reach, 0, -reach].map((along) => ({ x: this.x + Math.sin(this.yaw) * along, z: this.z + Math.cos(this.yaw) * along, r, along }));
  }

  // Out of walls. Scraping along one turns the car parallel to it, or the wheels would keep pushing into it and the
  // car would stick. Returns the speed (m/s) at which it ran straight into one, 0 if it did not.
  hitWalls(dt: number, rects: Rect[]): number {
    let speed = 0;
    for (const c of this.circles()) {
      const q = { x: c.x, z: c.z };
      resolveCircle(q, c.r, rects);
      const px = q.x - c.x;
      const pz = q.z - c.z;
      const push = Math.hypot(px, pz);
      if (push < 1e-6) continue;
      this.x += px;
      this.z += pz;
      const sideways = (px * Math.cos(this.yaw) - pz * Math.sin(this.yaw)) / push; // of the push, -1..1; near 0 is head-on
      if (c.along * this.speed > 0 && Math.abs(sideways) > 0.25) this.yaw += Math.sign(sideways * c.along) * Math.min(this.type.scrapeTurn * dt, Math.acos(Math.min(1, Math.abs(sideways))));
      if (this.yawRate * sideways * c.along < 0) this.yawRate = 0; // the wall stops an end that swings into it
      const into = (this.vx * px + this.vz * pz) / push; // negative: towards what it hit
      speed = Math.max(speed, -into);
      if (into < 0) {
        this.vx -= (px / push) * into;
        this.vz -= (pz / push) * into;
      }
    }
    return speed;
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

  // m above its wheels of the bonnet, the lowest part one can stand on.
  get hullTop() {
    const { size, y } = this.hitbox[0];
    return y + size[1] / 2;
  }

  // Its highest part: how high above its wheels, and where along the car, m.
  get roof() {
    return this.hitbox.map(({ size, y, z }) => ({ top: y + size[1] / 2, z })).reduce((a, b) => (b.top > a.top ? b : a));
  }

  // The highest part over p that is not above `reach`, m above its wheels; null when there is none.
  topAt(p: P, reach: number): number | null {
    const l = this.toLocal(p);
    let top: number | null = null;
    for (const { size, y, z } of this.hitbox) {
      const at = y + size[1] / 2;
      if (at > reach || Math.abs(l.x) > size[0] / 2 || Math.abs(l.z - z) > size[2] / 2) continue;
      top = Math.max(top ?? 0, at);
    }
    return top;
  }

  // m from the bodywork to a point on the ground, 0 inside.
  distanceTo(p: P): number {
    const l = this.toLocal(p);
    return Math.hypot(Math.max(0, Math.abs(l.x) - this.type.half.x), Math.max(0, Math.abs(l.z) - this.type.half.z));
  }

  // The way straight off the bodywork at p, of length 1.
  outward(p: P): P {
    const l = this.toLocal(p);
    const { x: hx, z: hz } = this.type.half;
    let x = l.x - Math.max(-hx, Math.min(hx, l.x));
    let z = l.z - Math.max(-hz, Math.min(hz, l.z));
    if (x === 0 && z === 0) { // inside: by the nearest side
      if (hx - Math.abs(l.x) < hz - Math.abs(l.z)) x = l.x < 0 ? -1 : 1;
      else z = l.z < 0 ? -1 : 1;
    }
    const d = Math.hypot(x, z);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    return { x: (x * cos + z * sin) / d, z: (z * cos - x * sin) / d };
  }

  // m/s at which the bodywork ran into a person during the last dt seconds; 0 if it did not. Looks back along
  // the car's movement for the side that reached him: a passing car does not hurt someone who walks into its door.
  // own: m/s, for somebody fast enough to be hurt by his own speed, on a motorcycle. He crashes into parked cars too.
  impact(p: P, r: number, dt: number, own: P = { x: 0, z: 0 }): number {
    const [vx, vz] = [this.vx - own.x, this.vz - own.z];
    if (vx === 0 && vz === 0) return 0; // standing, or only spinning
    const l = this.toLocal(p);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const sides = [
      { at: l.x, half: this.type.half.x + r, v: vx * cos - vz * sin },
      { at: l.z, half: this.type.half.z + r, v: vx * sin + vz * cos },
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
