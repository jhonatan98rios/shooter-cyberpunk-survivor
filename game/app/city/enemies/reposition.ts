import type { Car } from "../cars/car";
import { COVER } from "../config/cover";
import { resolveCircle, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import type { Cover, P3 } from "../cover/probe";
import type { Enemy, Post } from "./enemy";
import { hasLineOfSight, type Point } from "./nav";

// Keeps an enemy from shooting into the car he stands behind. It watches his line of fire: with that car in the way he
// holds his fire, and once he has stopped walking he moves to the nearest place around it with a clear line. The place
// is given to him as a post (enemy.ts), so the brain walks him there and knows nothing about this. A car farther away
// is the target's cover, not his: he shoots at it. One of these per enemy, owned by the squad. No scene access.

export type RepositionWorld = {
  cover: Cover;
  rects: Rect[]; // buildings and fences
  occupied: (p: Point, radius: number) => boolean; // a car stands there
};

const R = COVER.reposition;

export class Reposition {
  private readonly e: Enemy;
  private readonly world: RepositionWorld;
  private clock = 0; // s
  private checkT = 0; // s until the next look
  private blocker: Car | null = null; // the car he would shoot into
  private going: Post | null = null; // the place it gave him
  private arrived = false;
  private until = 0; // clock at which `going` ends, or the walk to it
  private crew: Post | null = null; // the post he came with: while that is good he stays behind the car

  constructor(enemy: Enemy, world: RepositionWorld) {
    this.e = enemy;
    this.world = world;
    this.checkT = R.checkEvery * ((enemy.slot * 0.618) % 1); // not everybody on the same frame
  }

  // Call every frame after the brain. chest: what he aims at. True while his line is free: he may shoot.
  update(target: Point, chest: P3, others: readonly (Enemy | undefined)[], dt: number): boolean {
    const { e } = this;
    this.clock += dt;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = R.checkEvery;
      this.blocker = this.inTheWay(e, chest);
    }

    if (this.going && e.post !== this.going) this.going = null; // he gave it up
    if (this.going && !this.arrived) {
      if (e.state === "engage") {
        this.arrived = true;
        this.until = this.clock + R.settle;
        this.blocker = this.inTheWay(e, chest);
      } else {
        if (this.clock >= this.until) this.advance(); // he cannot get there
        return false;
      }
    }
    if (this.blocker && e.state === "engage") {
      this.move(this.blocker, target, chest, others);
      return false;
    }
    return !this.blocker;
  }

  // The car next to `p` that a shot from there would hit.
  private inTheWay(p: Point, chest: P3): Car | null {
    const car = this.world.cover(muzzleAt(this.e, p, chest), chest)?.car;
    return car && car.distanceTo(p) < R.reach ? car : null;
  }

  private move(car: Car, target: Point, chest: P3, others: readonly (Enemy | undefined)[]) {
    const { e } = this;
    if (e.post !== this.going) this.crew = e.post;
    const place = this.findPlace(car, target, chest, others);
    if (!place) return this.advance();
    const { crew } = this;
    this.go((t) => {
      if (Math.hypot(car.vx, car.vz) > R.carSpeed || (crew ? !crew(t) : this.arrived && this.clock >= this.until)) return null;
      return car.toWorld(place);
    }, R.timeout);
  }

  // No good place: at the target for a moment, around whatever is in the way.
  private advance() {
    this.crew = null;
    const end = this.clock + R.advance;
    this.going = null;
    this.e.post = (t) => (this.clock < end ? t : null);
  }

  private go(post: Post, time: number) {
    this.going = this.e.post = post;
    this.arrived = false;
    this.until = this.clock + time;
  }

  // The nearest place around the car that he can shoot from, in the car's own axes.
  private findPlace(car: Car, target: Point, chest: P3, others: readonly (Enemy | undefined)[]): Point | null {
    const { e } = this;
    const { cover, rects, occupied } = this.world;
    const { radius, separation } = e.type;
    const taken = others.flatMap((o) => (!o || o === e || o.dead ? [] : [o, o.post?.(target) ?? o]));
    return (
      placesAround(car, radius)
        .map((place) => {
          const p = car.toWorld(place);
          const across = cover({ x: e.x, y: groundAt(e.x, e.z) + 0.5, z: e.z }, { x: p.x, y: groundAt(p.x, p.z) + 0.5, z: p.z }) ? R.around : 0;
          return { place, p, way: Math.hypot(p.x - e.x, p.z - e.z) + across };
        })
        .sort((a, b) => a.way - b.way)
        .find(({ p }) => {
          if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < separation)) return false;
          if (resolveCircle({ ...p }, radius, rects) || occupied(p, radius) || !hasLineOfSight(p, target, rects, radius)) return false;
          // the brain stops him near the place, not on it
          const d = Math.hypot(chest.x - p.x, chest.z - p.z) || 1;
          const sx = ((chest.z - p.z) / d) * R.sway;
          const sz = (-(chest.x - p.x) / d) * R.sway;
          return [-1, 0, 1].every((k) => !this.inTheWay({ x: p.x + sx * k, z: p.z + sz * k }, chest));
        })?.place ?? null
    );
  }
}

// Where his gun is when he stands at p and faces the target.
function muzzleAt(e: Enemy, p: Point, target: Point): P3 {
  const [mx, my, mz] = e.type.muzzle;
  const d = Math.hypot(target.x - p.x, target.z - p.z) || 1;
  const sin = (target.x - p.x) / d;
  const cos = (target.z - p.z) / d;
  return { x: p.x + mx * cos + mz * sin, y: groundAt(p.x, p.z) + my, z: p.z - mx * sin + mz * cos };
}

// Next to the bodywork, all around it, corners included.
function placesAround(car: Car, radius: number): Point[] {
  const x = car.type.half.x + R.gap + radius;
  const z = car.type.half.z + R.gap + radius;
  const along = (half: number) => {
    const n = Math.ceil((2 * half) / R.step);
    return Array.from({ length: n + 1 }, (_, i) => -half + (2 * half * i) / n);
  };
  return [...along(z).flatMap((a) => [{ x, z: a }, { x: -x, z: a }]), ...along(x).slice(1, -1).flatMap((a) => [{ x: a, z }, { x: a, z: -z }])];
}
