import type { Rect } from "../core/collision";
import { hasLineOfSight, type Nav, type Point } from "../enemies/nav";

// The way of a machine to the player: straight when it fits there, else along the ways of the map, cutting every corner it can.
// Pure.

export class Route {
  private path: Point[] = [];
  private t = 0; // s until it looks for a new way

  // body: m of clear ground it needs to each side. every: s between two looks for a way
  constructor(private nav: Nav, private body: number, private every: number) {}

  clear = (a: Point, b: Point, rects: readonly Rect[]) => hasLineOfSight({ x: a.x, z: a.z }, { x: b.x, z: b.z }, rects, this.body);

  // Where to go now.
  next(dt: number, me: Point, prey: Point, rects: readonly Rect[]): Point {
    this.t -= dt;
    if (this.t <= 0) {
      this.t = this.every;
      if (this.clear(me, prey, rects)) this.path = [];
      else {
        const all = [...this.nav.findPath(me, prey), this.nav.roadPoint(prey)];
        // the farthest it can go to in a straight line
        let first = all.length - 1;
        while (first > 0 && !this.clear(me, all[first], rects)) first--;
        this.path = all.slice(first);
      }
    }
    while (this.path.length > 1 && Math.hypot(this.path[0].x - me.x, this.path[0].z - me.z) < this.body + 2) this.path.shift();
    return this.path[0] ?? { x: prey.x, z: prey.z };
  }

  forget() {
    this.t = 0;
    this.path = [];
  }
}
