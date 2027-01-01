import { URUBU as U } from "../config/machines";
import { resolveCircle, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { angleDiff, easeInOut, randIn, turnToward } from "../core/math";
import { Pushback } from "../core/pushback";
import type { Boost } from "../enemies/enemy";
import type { Nav, Point } from "../enemies/nav";
import { Route } from "./way";

// What an Urubu on a motorcycle does: it never stops. It comes at the player, charges at where he will be, misses him or
// not, rides on and turns around far behind him. Pure: riders.ts draws it. Yaw 0 looks along +Z.

export type RiderSenses = {
  prey: Point & { vx: number; vz: number }; // m/s
  sees: boolean;
  others: readonly Point[];
  rects: Rect[];
};

const FEELERS = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6, -2.6]; // rad off the way it wants to go

export class RiderBrain {
  x: number;
  z: number;
  y: number;
  yaw: number;
  speed: number = U.cruise;
  lean = 0; // rad, positive to its left
  hp: number;
  readonly maxHp: number;
  readonly damage: number;
  mode: "hunt" | "charge" | "past" | "down" | "fallen" = "hunt"; // down: a car knocked it over, he lives and gets up again
  fallT = 0; // s since it was killed
  private t = 0; // s left of riding on
  private downT = 0; // s since it was knocked over
  private away = 0; // rad, the way from the car that did it
  private vy = 0;
  private push = new Pushback(); // of a car that hit it
  private spin = 0; // rad/s it skids round at
  private side = 0; // it falls to: 1 its left, -1 its right, 0 not decided
  private route: Route;

  constructor(nav: Nav, at: Point, toward: Point, boost: Boost, private rng: () => number = Math.random) {
    this.x = at.x;
    this.z = at.z;
    this.y = groundAt(at.x, at.z);
    this.yaw = Math.atan2(toward.x - at.x, toward.z - at.z);
    this.hp = this.maxHp = U.health * boost.health;
    this.damage = boost.damage;
    this.route = new Route(nav, U.radius + 0.5, U.repath);
  }

  get dead() {
    return this.mode === "fallen";
  }

  get down() {
    return this.mode === "down";
  }

  get gone() {
    return this.dead && this.fallT >= U.fall.time;
  }

  // Low enough for a car to touch it: a hop over a crest is not.
  get low() {
    return this.y < groundAt(this.x, this.z) + U.clears;
  }

  // m/s
  get velocity(): Point {
    return { x: Math.sin(this.yaw) * this.speed, z: Math.cos(this.yaw) * this.speed };
  }

  get airborne() {
    return this.y > groundAt(this.x, this.z) + 0.05;
  }

  takeDamage(amount: number): boolean {
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp > 0) return false;
    this.mode = "fallen";
    return true;
  }

  // A car hit it. shove: m/s, of the car. It leaves its wheels, skids away and lies.
  knockDown(shove: Point) {
    const { bounce, up, spin } = U.knock;
    const own = this.velocity;
    const [vx, vz] = [shove.x - own.x * bounce, shove.z - own.z * bounce];
    this.push.add(vx, vz);
    this.speed = 0;
    this.vy = up;
    this.side = Math.sign(vx * Math.cos(this.yaw) - vz * Math.sin(this.yaw)) || (this.rng() < 0.5 ? -1 : 1);
    this.spin = this.side * spin * Math.hypot(vx, vz);
    if (this.dead) return;
    this.mode = "down";
    this.downT = 0;
    this.away = vx || vz ? Math.atan2(vx, vz) : this.yaw;
  }

  // 0..1: how far it lies on its side.
  get lying() {
    return Math.max(0, (Math.abs(this.lean) - U.lean) / (U.fall.lean - U.lean));
  }

  place(at: Point, toward: Point) {
    this.x = at.x;
    this.z = at.z;
    this.y = groundAt(at.x, at.z);
    this.vy = this.spin = this.side = this.lean = 0;
    this.push.stop();
    this.yaw = Math.atan2(toward.x - at.x, toward.z - at.z);
    this.mode = "hunt";
    this.route.forget();
  }

  private rideOn() {
    this.mode = "past";
    this.t = randIn(U.past, this.rng);
  }

  // It hit him.
  struck() {
    this.rideOn();
  }

  // Ahead of him by the time it needs to get there.
  private meet(prey: RiderSenses["prey"], far: number): Point {
    const s = Math.min(1.2, far / U.charge.speed) * U.charge.lead;
    return { x: prey.x + prey.vx * s, z: prey.z + prey.vz * s };
  }

  update(dt: number, { prey, sees, others, rects }: RiderSenses) {
    if (this.dead) {
      this.fallT += dt;
      this.speed *= Math.exp(-U.fall.drag * dt);
      return this.topple(dt, rects);
    }
    if (this.down) {
      const { time, rise } = U.knock;
      this.downT += dt;
      if (this.downT < time) return this.topple(dt, rects);
      this.lean = this.side * U.fall.lean * easeInOut(Math.max(0, 1 - (this.downT - time) / rise));
      this.yaw = turnToward(this.yaw, this.away, U.knock.turnRate * dt);
      if (this.downT >= time + rise) {
        this.mode = "past"; // not straight into the same car
        this.t = U.knock.off;
        this.side = this.spin = 0;
        this.route.forget();
      }
      return this.roll(dt, rects);
    }
    const far = Math.hypot(prey.x - this.x, prey.z - this.z);
    const target = sees ? this.meet(prey, far) : prey;
    const off = angleDiff(this.yaw, Math.atan2(target.x - this.x, target.z - this.z));

    let to = this.yaw;
    let want: number = U.cruise;
    let rate: number = U.turnRate;
    if (this.mode === "charge") {
      want = U.charge.speed;
      rate = U.charge.turnRate;
      to = this.yaw + off;
      if (Math.abs(off) > 1.2 || !sees) this.rideOn(); // past him
    } else if (this.mode === "past") {
      if ((this.t -= dt) <= 0) this.mode = "hunt";
    } else if (sees && far < U.charge.from && Math.abs(off) < U.charge.within) this.mode = "charge";
    else if (sees && far < U.wide) this.rideOn(); // too near to turn towards him
    else {
      const p = this.route.next(dt, this, target, rects);
      to = Math.atan2(p.x - this.x, p.z - this.z);
      if (Math.abs(angleDiff(this.yaw, to)) > 0.8) want *= 0.75;
    }

    // walls ahead: the nearest free way next to the one it wants
    const reach = this.mode === "charge" ? Math.min(U.feelers, far) : U.feelers;
    const open = FEELERS.map((f) => to + f).find((a) => this.route.clear(this, { x: this.x + Math.sin(a) * reach, z: this.z + Math.cos(a) * reach }, rects));
    if (open !== undefined && open !== to) {
      to = open;
      rate = U.turnRate * 1.4;
      want = Math.min(want, U.cruise * 0.7);
      if (this.mode === "charge") this.rideOn();
    }

    const before = this.yaw;
    if (!this.airborne) this.yaw = turnToward(this.yaw, to, rate * dt);
    const bend = angleDiff(before, this.yaw) / Math.max(dt, 1e-6);
    const lean = Math.max(-U.lean, Math.min(U.lean, (bend * this.speed) / 28));
    this.lean += (lean - this.lean) * Math.min(1, 7 * dt);
    this.speed += Math.max(-U.brake * dt, Math.min(U.accel * dt, want - this.speed));
    for (const o of others) {
      if (o === this) continue;
      const [ox, oz] = [this.x - o.x, this.z - o.z];
      const d = Math.hypot(ox, oz);
      if (d >= U.apart || d < 1e-6) continue;
      this.x += (ox / d) * (U.apart - d) * 2 * dt;
      this.z += (oz / d) * (U.apart - d) * 2 * dt;
    }
    this.roll(dt, rects);
  }

  // Over onto its side, on along its nose or where a car threw it.
  private topple(dt: number, rects: Rect[]) {
    this.side ||= this.lean < 0 ? -1 : 1;
    this.lean += (this.side * U.fall.lean - this.lean) * Math.min(1, 5 * dt);
    this.yaw += this.spin * dt;
    this.spin *= Math.exp(-U.knock.settle * dt);
    this.push.step(this, U.radius, rects, dt);
    this.roll(dt, rects);
  }

  // On along its nose, over the ground or in the air above it.
  private roll(dt: number, rects: Rect[]) {
    const ground = groundAt(this.x, this.z);
    const [dx, dz] = [Math.sin(this.yaw) * this.speed * dt, Math.cos(this.yaw) * this.speed * dt];
    this.x += dx;
    this.z += dz;
    if (resolveCircle(this, U.radius, rects)) this.bump();
    const now = groundAt(this.x, this.z);
    this.vy -= U.gravity * dt;
    this.y += this.vy * dt;
    if (this.y > now) return;
    this.y = now;
    this.vy = dt > 0 ? Math.max(-12, Math.min(7, (now - ground) / dt)) : 0; // the slope it rides up throws it on
  }

  // It ran into something.
  bump() {
    if (this.speed > U.cruise * U.crash) this.speed = U.cruise * U.crash;
    if (!this.dead && !this.down && this.mode !== "hunt") this.mode = "hunt";
  }
}
