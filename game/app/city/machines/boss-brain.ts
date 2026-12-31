import { BOSS as B } from "../config/machines";
import { resolveCircle, type Rect } from "../core/collision";
import { angleDiff, randIn, turnToward } from "../core/math";
import type { Boost } from "../enemies/enemy";
import type { Nav, Point } from "../enemies/nav";
import { Gun } from "./gun";
import { Route } from "./way";

// What the boss of the desert does: a bulldozer that nobody drives. It comes for the player around the ruins it does not fit
// between, shoots with three turrets, and charges: it stands, lowers its blade, roars, and runs straight on. A ruin in its way
// stuns it. Hurt enough it gets faster and calls robots. Pure: boss.ts draws it. Yaw 0 looks along +Z.

export type BossTurret = {
  readonly kind: "side" | "top";
  readonly side: 1 | -1 | 0; // left, right, middle
  readonly gun: Gun;
  yaw: number; // rad, in the world
  hp: number;
};

export type BossSenses = {
  prey: Point;
  alive: boolean;
  sees: readonly boolean[]; // of each turret: nothing between it and him
  rects: Rect[];
};

export type BossEvents = {
  shoot: (turret: number) => void;
  roar: () => void; // it is about to charge
  crash: () => void; // it ran into a ruin
  rage: () => void;
  call: (robots: number) => void;
  burst: (last: boolean) => void; // one of the explosions of its end
};

type Phase = "arriving" | "hunt" | "windup" | "charge" | "rest" | "dying" | "gone";
const SIDES = [1, -1, 0] as const;
const BODY = 8.8; // m, the circle that walls push out

export class BossBrain {
  x: number;
  z: number;
  yaw: number;
  speed = 0; // m/s
  blade = 0; // 0 lifted, 1 on the ground
  hp: number;
  readonly maxHp: number;
  readonly damage: number;
  readonly turrets: BossTurret[];
  phase: Phase = "arriving";
  raging = false;
  private t = 0; // s left of what it does now
  private chargeT: number; // s until the next one
  private callT = 0;
  private burstT = 0;
  private left = 0; // m of the charge
  private route: Route;

  constructor(nav: Nav, at: Point, toward: Point, boost: Boost, private rng: () => number = Math.random) {
    this.x = at.x;
    this.z = at.z;
    this.yaw = Math.atan2(toward.x - at.x, toward.z - at.z);
    this.hp = this.maxHp = B.health * boost.health;
    this.damage = boost.damage;
    this.chargeT = randIn(B.charge.every, rng) / 2;
    this.route = new Route(nav, B.clearance, B.repath);
    this.turrets = SIDES.map((side) => {
      const kind = side ? "side" : "top";
      return { kind, side, yaw: this.yaw, hp: B.turrets[kind].health * boost.health, gun: new Gun(B.turrets[kind], rng) };
    });
  }

  get fighting() {
    return this.phase !== "dying" && this.phase !== "gone";
  }

  // True if that was the end of it.
  takeDamage(amount: number): boolean {
    if (!this.fighting) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp > 0) return false;
    this.phase = "dying";
    this.t = B.end.time;
    this.burstT = 0;
    for (const t of this.turrets) t.gun.stop();
    return true;
  }

  // True if the turret is gone now. It costs the whole machine something too.
  hurtTurret(i: number, amount: number): boolean {
    const t = this.turrets[i];
    if (!this.fighting || t.hp <= 0) return false;
    t.hp = Math.max(0, t.hp - amount);
    if (t.hp > 0) return false;
    t.gun.stop();
    this.takeDamage(this.maxHp * B.lostTurret);
    return true;
  }

  // Where p is, seen from it: x to its left, z ahead.
  toLocal(p: Point): Point {
    const [dx, dz] = [p.x - this.x, p.z - this.z];
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }

  toWorld(l: Point): Point {
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    return { x: this.x + l.x * c + l.z * s, z: this.z - l.x * s + l.z * c };
  }

  // Does a circle there touch it? at: where it is, seen from it.
  touches(p: Point, radius: number): Point | null {
    const l = this.toLocal(p);
    return Math.abs(l.x) < B.half + radius && l.z > B.rear - radius && l.z < B.front + radius ? l : null;
  }

  // Moves a circle out of it, by the nearest side.
  pushOut(p: Point, radius: number): boolean {
    const l = this.touches(p, radius);
    if (!l) return false;
    const ways = [B.half + radius - l.x, B.half + radius + l.x, B.front + radius - l.z, l.z - B.rear + radius]; // left, right, ahead, behind
    const best = ways.indexOf(Math.min(...ways));
    if (best < 2) l.x = (best ? -1 : 1) * (B.half + radius);
    else l.z = best === 2 ? B.front + radius : B.rear - radius;
    const out = this.toWorld(l);
    p.x = out.x;
    p.z = out.z;
    return true;
  }

  private rest(s: number) {
    this.phase = "rest";
    this.t = s;
    this.chargeT = randIn(B.charge.every, this.rng) * (this.raging ? B.rage.every : 1);
    this.route.forget();
  }

  update(dt: number, senses: BossSenses, on: BossEvents) {
    const { prey, alive, rects } = senses;
    if (this.phase === "gone") return;
    if (this.phase === "dying") return this.die(dt, rects, on);
    const C = B.charge;
    const fast = this.raging ? B.rage.speed : 1;
    const far = Math.hypot(prey.x - this.x, prey.z - this.z);
    const off = angleDiff(this.yaw, Math.atan2(prey.x - this.x, prey.z - this.z));
    const free = () => this.route.clear(this, prey, rects);

    if (!this.raging && this.hp < this.maxHp * B.rage.from) {
      this.raging = true;
      this.callT = 1.5;
      on.rage();
    }
    if (this.raging && alive && (this.callT -= dt) <= 0) {
      this.callT = B.rage.robotsEvery;
      on.call(B.rage.robots);
    }

    let want = 0; // m/s
    let accel: number = B.accel;
    let to = this.yaw;
    let rate = B.turnRate * fast;
    let low = 0; // the blade
    this.t -= dt;
    this.chargeT -= dt;
    if (this.phase === "arriving" || this.phase === "hunt") {
      if (this.phase === "arriving" && far < 75) this.phase = "hunt";
      const p = this.route.next(dt, this, prey, rects);
      to = far < B.near ? this.yaw + off : Math.atan2(p.x - this.x, p.z - this.z);
      if (far > B.near) want = (this.phase === "arriving" ? B.arrival.speed : B.speed) * fast * Math.max(0, Math.cos(angleDiff(this.yaw, to)));
      if (alive && this.chargeT <= 0 && far > C.dist[0] && far < C.dist[1] && Math.abs(off) < C.within && free()) {
        this.phase = "windup";
        this.t = C.windup / fast;
        on.roar();
      }
    } else if (this.phase === "windup") {
      to = this.yaw + off;
      rate = C.windupTurn;
      low = 1;
      if (this.t <= 0) {
        this.phase = "charge";
        this.t = C.time;
        this.left = far + C.past;
      }
    } else if (this.phase === "charge") {
      want = C.speed * fast;
      accel = C.accel;
      low = 1;
      if (Math.abs(off) < 1.2) {
        to = this.yaw + off;
        rate = C.turnRate;
      }
      if (this.t <= 0 || this.left <= 0) this.rest(C.rest / fast);
    } else if (this.t <= 0) this.phase = "hunt"; // rest

    this.yaw = turnToward(this.yaw, to, rate * dt);
    this.speed += Math.max(-9 * dt, Math.min(accel * dt, want - this.speed));
    this.blade += (low - this.blade) * Math.min(1, 3.5 * dt);
    const stopped = this.roll(dt, rects);
    if (this.phase === "charge") {
      this.left -= this.speed * dt;
      if (stopped && this.speed > 5) {
        this.speed = 0;
        this.rest(C.stunned);
        on.crash();
      }
    }
    this.aim(dt, senses, on);
  }

  // On along its nose. True if a wall held it.
  private roll(dt: number, rects: Rect[]): boolean {
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const from = { x: this.x, z: this.z };
    this.x += s * this.speed * dt;
    this.z += c * this.speed * dt;
    if (!resolveCircle(this, BODY, rects)) return false;
    return (this.x - from.x) * s + (this.z - from.z) * c < this.speed * dt * 0.6;
  }

  private aim(dt: number, { prey, alive, sees }: BossSenses, on: BossEvents) {
    const ready = this.phase !== "arriving" && this.phase !== "charge";
    this.turrets.forEach((t, i) => {
      if (t.hp <= 0) return;
      const T = B.turrets[t.kind];
      const at = this.toWorld({ x: t.side * 3.9, z: -3.1 });
      const bearing = Math.atan2(prey.x - at.x, prey.z - at.z);
      const far = Math.hypot(prey.x - at.x, prey.z - at.z);
      const rel = angleDiff(this.yaw, bearing);
      const inArc = !t.side || rel * t.side > -B.arc; // not through its own cab
      t.yaw = turnToward(t.yaw, inArc ? bearing : this.yaw, T.turn * dt);
      const can = ready && alive && inArc && sees[i] && far < T.reach && far > T.closest && Math.abs(angleDiff(t.yaw, bearing)) < 0.1;
      t.gun.update(dt, can, true, () => on.shoot(i));
    });
  }

  private die(dt: number, rects: Rect[], on: BossEvents) {
    this.speed *= Math.exp(-1.2 * dt);
    this.blade += (1 - this.blade) * Math.min(1, 2 * dt);
    this.roll(dt, rects);
    this.t -= dt;
    if (this.t <= 0) {
      this.phase = "gone";
      return on.burst(true);
    }
    if ((this.burstT -= dt) > 0) return;
    this.burstT = B.end.every * (0.6 + 0.8 * this.rng());
    on.burst(false);
  }
}
