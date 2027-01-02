import { URUBU as U } from "../config/machines";
import { resolveCircle, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { angleDiff, easeInOut, randIn, turnToward } from "../core/math";
import { Pushback } from "../core/pushback";
import type { Boost } from "../enemies/enemy";
import { hasLineOfSight, type Nav, type Point } from "../enemies/nav";
import { Route } from "./way";

// What an Urubu on a motorcycle does: it never stops. It comes at the player, charges at where he will be, misses him or
// not, rides on and turns around far behind him. While it is not its turn (rider-turns.ts) it circles around him. Pure: riders.ts draws it. Yaw 0 looks along +Z.

export type RiderSenses = {
  prey: Point & { vx: number; vz: number }; // m/s
  sees: boolean;
  others: readonly Point[];
  rects: Rect[];
};

const FEELERS = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6, -2.6]; // rad off the way it wants to go

const touching = (a: Point, b: Point, rects: readonly Rect[]) => hasLineOfSight({ x: a.x, z: a.z }, { x: b.x, z: b.z }, rects, U.radius * 0.9);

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
  order: "free" | "circle" | "attack" = "free"; // circle: others attack, attack: it is its turn
  mode: "hunt" | "circle" | "charge" | "past" | "down" | "fallen" = "hunt"; // down: a car knocked it over, he lives and gets up again
  fallT = 0; // s since it was killed
  private t = 0; // s left of riding on
  private downT = 0; // s since it was knocked over
  private away = 0; // rad, the way from the car that did it
  private vy = 0;
  private push = new Pushback(); // of a car that hit it
  private spin = 0; // rad/s it skids round at
  private side = 0; // it falls to: 1 its left, -1 its right, 0 not decided
  stuck = 0; // s since it last got on
  private was: Point = { x: 0, z: 0 }; // where that was
  private detour = 0; // s left of leaving the circle, it got stuck among ruins
  private aside = 0; // rad, the way he rides off after he hit a car
  private asideT = 0; // s left of turning there
  private swayT = Infinity; // s since then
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
    this.downT = this.stuck = this.asideT = 0;
    this.away = vx || vz ? Math.atan2(vx, vz) : this.yaw;
  }

  // He hit the vehicle of the player and keeps his wheels: off along its side, swaying. out: away from it, of length 1.
  glance(out: Point) {
    const { off, push, keep, time } = U.glance;
    const nose = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
    const across = nose.x * out.z - nose.z * out.x;
    const side = Math.abs(across) < 0.1 ? (this.rng() < 0.5 ? -1 : 1) : Math.sign(across); // head on: either way
    this.rideOn();
    this.aside = Math.atan2(out.z * side + out.x * off, -out.x * side + out.z * off);
    this.asideT = time;
    this.swayT = 0;
    this.speed *= keep;
    this.push.add(out.x * push, out.z * push);
  }

  get glancing() {
    return this.asideT > 0;
  }

  // 0..1: how far it lies on its side.
  get lying() {
    return Math.max(0, (Math.abs(this.lean) - U.lean) / (U.fall.lean - U.lean));
  }

  place(at: Point, toward: Point) {
    this.x = at.x;
    this.z = at.z;
    this.y = groundAt(at.x, at.z);
    this.vy = this.spin = this.side = this.lean = this.stuck = this.detour = this.asideT = 0;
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

  // No way on along the circle: for a moment it takes the one to him, which leads out of every corner.
  private unstick(dt: number) {
    const { within, time, detour } = U.circle.stuck;
    this.detour -= dt;
    this.stuck += dt;
    if (Math.hypot(this.x - this.was.x, this.z - this.was.z) > within) {
      this.was = { x: this.x, z: this.z };
      this.stuck = 0;
    } else if (this.stuck > time && this.detour <= 0) {
      this.detour = detour;
      this.route.forget();
    }
  }

  // The next place on the circle around him, and how fast to go there to keep the gaps even.
  private around(prey: Point, others: readonly Point[]): { at: Point; speed: number } {
    const { radius, join, ahead, spread } = U.circle;
    const mine = Math.atan2(this.x - prey.x, this.z - prey.z);
    let gap = Math.PI * 2; // rad to the next one ahead
    let n = 1;
    for (const o of others) {
      if (o === this || Math.hypot(o.x - prey.x, o.z - prey.z) > join) continue;
      n++;
      const a = angleDiff(mine, Math.atan2(o.x - prey.x, o.z - prey.z));
      gap = Math.min(gap, a < 0 ? a + Math.PI * 2 : a);
    }
    const even = (Math.PI * 2) / n;
    const a = mine + ahead;
    return {
      at: { x: prey.x + Math.sin(a) * radius, z: prey.z + Math.cos(a) * radius },
      speed: U.cruise * (1 + spread * Math.max(-1, Math.min(1, (gap - even) / even))),
    };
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
    this.unstick(dt);
    if (this.order === "circle") {
      if (this.mode !== "past") this.mode = far < U.circle.join && this.detour <= 0 ? "circle" : "hunt";
    } else if (this.mode === "circle") {
      this.mode = "hunt";
      this.route.forget();
    }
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
      if (this.asideT > 0) {
        this.asideT -= dt;
        to = this.aside;
        rate = U.glance.turnRate;
      }
      if ((this.t -= dt) <= 0) this.mode = "hunt";
    } else if (this.mode === "circle") {
      const { at, speed } = this.around(prey, others);
      want = speed;
      const p = this.route.next(dt, this, at, rects); // around the ruins on the circle
      to = Math.atan2(p.x - this.x, p.z - this.z);
    } else if (this.order !== "circle" && sees && far < U.charge.from && Math.abs(off) < U.charge.within) this.mode = "charge";
    else if (sees && far < (this.order === "attack" ? U.circle.near : U.wide)) this.rideOn(); // too near to turn towards him
    else {
      const p = this.route.next(dt, this, target, rects);
      to = Math.atan2(p.x - this.x, p.z - this.z);
      if (Math.abs(angleDiff(this.yaw, to)) > 0.8) want *= 0.75;
    }

    // walls ahead: the nearest free way next to the one it wants
    const reach = this.mode === "charge" ? Math.min(U.feelers, far) : U.feelers;
    const free = (m: number, clear = this.route.clear) => FEELERS.map((f) => to + f).find((a) => clear(this, { x: this.x + Math.sin(a) * m, z: this.z + Math.cos(a) * m }, rects));
    const open = free(reach) ?? free(reach / 3) ?? free(reach / 3, touching); // in a corner the way out is short, and along a wall it touches there is no room to spare
    if (open !== undefined && open !== to) {
      to = open;
      rate = U.turnRate * 1.4;
      want = Math.min(want, U.cruise * 0.7);
      if (this.mode === "charge") this.rideOn();
    }

    const before = this.yaw;
    if (!this.airborne) this.yaw = turnToward(this.yaw, to, rate * dt);
    const bend = angleDiff(before, this.yaw) / Math.max(dt, 1e-6);
    this.swayT += dt;
    const { wobble, beat, settle } = U.glance;
    const sway = this.swayT < 2 ? wobble * Math.sin(beat * this.swayT) * Math.exp(-settle * this.swayT) : 0;
    const lean = Math.max(-U.lean, Math.min(U.lean, (bend * this.speed) / 28 + sway));
    this.lean += (lean - this.lean) * Math.min(1, (sway ? 14 : 7) * dt);
    this.speed += Math.max(-U.brake * dt, Math.min(U.accel * dt, want - this.speed));
    for (const o of others) {
      if (o === this) continue;
      const [ox, oz] = [this.x - o.x, this.z - o.z];
      const d = Math.hypot(ox, oz);
      if (d >= U.apart || d < 1e-6) continue;
      this.x += (ox / d) * (U.apart - d) * 2 * dt;
      this.z += (oz / d) * (U.apart - d) * 2 * dt;
    }
    this.push.step(this, U.radius, rects, dt);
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
