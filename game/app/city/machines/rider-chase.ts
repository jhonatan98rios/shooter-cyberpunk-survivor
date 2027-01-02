import type { Car } from "../cars/car";
import { URUBU as U } from "../config/machines";
import type { RiderBrain } from "./rider-brain";

// The Urubus chase a player who drives fast: they ride in two columns, left and right of him, and from the front of each
// one after the other throws his motorcycle against his side. This says who rides where and whose turn it is; rider-brain.ts
// rides. While he drives slowly or stands there are no columns: they charge. Pure.

export type Lane = { side: 1 | -1; row: number }; // side: 1 his left. row: 0 next to him, the others behind

export class RiderChase {
  private on = false;
  private t = 0; // s since the last turn began
  private time = 0;
  private last = new WeakMap<RiderBrain, number>(); // when his last turn began

  // car: the player drives it, null: he does not, or is dead.
  update(dt: number, all: readonly RiderBrain[], car: Car | null, sees: (b: RiderBrain) => boolean) {
    const F = U.flank;
    this.time += dt;
    this.t += dt;
    this.on = !!car && car.speed > (this.on ? F.until : F.from);
    if (!car || !this.on) {
      this.t = 0;
      for (const b of all) b.lane = null;
      return;
    }
    const columns: Record<1 | -1, { b: RiderBrain; at: number }[]> = { 1: [], [-1]: [] };
    for (const b of all) {
      const l = car.toLocal(b);
      // who is still ahead of him comes at him head on
      if (b.down || (!b.lane && l.z > car.type.half.z + F.ahead && !b.follows(car))) {
        b.lane = null;
        continue;
      }
      const side = b.lane?.side ?? (l.x < 0 ? -1 : 1);
      const tired = this.time - (this.last.get(b) ?? -Infinity) < F.back; // he lets the next one come to the front
      columns[side].push({ b, at: l.z - (tired ? F.spacing * 2 : 0) + (b.lane?.row === 0 ? 2 : 0) });
    }
    for (const side of [1, -1] as const) columns[side].sort((p, q) => q.at - p.at);
    for (const side of [1, -1] as const) {
      const other = -side as 1 | -1;
      while (columns[side].length > columns[other].length + 1) columns[other].push(columns[side].pop()!); // the last one goes over, behind him
    }
    for (const side of [1, -1] as const) columns[side].forEach(({ b }, row) => (b.lane = { side, row }));

    if (this.t < F.every) return;
    const ready = [columns[1][0]?.b, columns[-1][0]?.b].filter((b) => b && b.abreast(car) && sees(b));
    ready.sort((a, b) => (this.last.get(a) ?? 0) - (this.last.get(b) ?? 0));
    if (!ready.length) return;
    ready[0].swerve();
    this.last.set(ready[0], this.time);
    this.t = 0;
  }

  clear() {
    this.on = false;
    this.t = 0;
  }
}
