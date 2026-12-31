import { ROBOT as R } from "../config/machines";
import { resolveCircle, type Rect } from "../core/collision";
import { angleDiff, turnToward } from "../core/math";
import type { Boost } from "../enemies/enemy";
import type { Nav, Point } from "../enemies/nav";
import { Gun } from "./gun";
import { Route } from "./way";

// What a robot of the desert does: it drives up to the player, keeps going around him at some distance and fires bursts from
// its turret. Pure: robots.ts draws it. Yaw 0 looks along +Z.

export type RobotSenses = {
  prey: Point;
  sees: boolean; // nothing between its turret and him
  mayShoot: boolean;
  others: readonly Point[]; // robots, itself among them
  rects: Rect[];
};

export class RobotBrain {
  x: number;
  z: number;
  yaw: number;
  speed = 0; // m/s
  turret: number; // rad, in the world
  hp: number;
  readonly maxHp: number;
  readonly damage: number; // of its shots, times that in the config
  readonly gun: Gun;
  private route: Route;
  private side: number; // it goes around him this way

  constructor(nav: Nav, at: Point, toward: Point, boost: Boost, rng: () => number = Math.random) {
    this.x = at.x;
    this.z = at.z;
    this.yaw = this.turret = Math.atan2(toward.x - at.x, toward.z - at.z);
    this.hp = this.maxHp = R.health * boost.health;
    this.damage = boost.damage;
    this.gun = new Gun(R.gun, rng);
    this.route = new Route(nav, R.radius + 0.3, R.repath);
    this.side = rng() < 0.5 ? 1 : -1;
  }

  get dead() {
    return this.hp <= 0;
  }

  // True if that was the end of it.
  takeDamage(amount: number): boolean {
    this.hp = Math.max(0, this.hp - amount);
    return this.dead;
  }

  place(at: Point) {
    this.x = at.x;
    this.z = at.z;
    this.speed = 0;
    this.gun.stop();
    this.route.forget();
  }

  update(dt: number, { prey, sees, mayShoot, others, rects }: RobotSenses, shoot: () => void) {
    const [dx, dz] = [prey.x - this.x, prey.z - this.z];
    const far = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const around = sees && far < R.hold;

    let to = around ? bearing + (this.side * Math.PI) / 2 : 0;
    if (!around) {
      const p = this.route.next(dt, this, prey, rects);
      to = Math.atan2(p.x - this.x, p.z - this.z);
    }
    const off = angleDiff(this.yaw, to);
    this.yaw = turnToward(this.yaw, to, R.turnRate * dt);
    const want = R.speed * (around ? R.around : 1) * Math.max(0, Math.cos(off));
    const step = R.accel * dt;
    this.speed += Math.max(-step, Math.min(step, want - this.speed));

    const from = { x: this.x, z: this.z };
    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;
    for (const o of others) {
      if (o === this) continue;
      const [ox, oz] = [this.x - o.x, this.z - o.z];
      const d = Math.hypot(ox, oz);
      if (d >= R.apart || d < 1e-6) continue;
      this.x += (ox / d) * (R.apart - d) * dt;
      this.z += (oz / d) * (R.apart - d) * dt;
    }
    if (resolveCircle(this, R.radius, rects) && around && Math.hypot(this.x - from.x, this.z - from.z) < this.speed * dt * 0.5) this.side *= -1; // a wall: the other way around

    const aim = sees || far < R.hold ? bearing : this.yaw;
    this.turret = turnToward(this.turret, aim, R.turret * dt);
    this.gun.update(dt, sees && far < R.reach && Math.abs(angleDiff(this.turret, bearing)) < 0.12, mayShoot, shoot);
  }
}
