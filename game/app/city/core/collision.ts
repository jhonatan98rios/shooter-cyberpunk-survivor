import { groundAt } from "./ground";

// 2D collision on the ground plane: circles (people) against axis-aligned rectangles (buildings,
// fences). Shared by the player and the enemies. No physics engine needed.

// top: m, a flat roof somebody can stand on. None: it is in the way at any height. ledge: the edge of a roof or something on
// it, which nobody makes his way over (enemies/roofs.ts).
export type Rect = { x0: number; x1: number; z0: number; z1: number; top?: number; ledge?: true };

export function rectFromCentre(x: number, z: number, sx: number, sz: number): Rect {
  return { x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2 };
}

// Pushes a circle out of every rectangle it overlaps. Returns true if it moved.
// reach: m, a roof up to this height does not stop it. Without it every rectangle does.
export function resolveCircle(p: { x: number; z: number }, r: number, rects: Rect[], reach = -Infinity): boolean {
  let moved = false;
  for (let pass = 0; pass < 4; pass++) {
    let any = false;
    for (const q of rects) {
      if (p.x - q.x1 >= r || q.x0 - p.x >= r || p.z - q.z1 >= r || q.z0 - p.z >= r) continue; // most are nowhere near
      if (q.top !== undefined && q.top <= reach) continue;
      const cx = Math.max(q.x0, Math.min(p.x, q.x1));
      const cz = Math.max(q.z0, Math.min(p.z, q.z1));
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      any = moved = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * r;
        p.z = cz + (dz / d) * r;
      } else {
        // centre inside the rectangle: leave through the nearest side
        const l = p.x - q.x0;
        const rr = q.x1 - p.x;
        const t = p.z - q.z0;
        const b = q.z1 - p.z;
        const m = Math.min(l, rr, t, b);
        if (m === l) p.x = q.x0 - r;
        else if (m === rr) p.x = q.x1 + r;
        else if (m === t) p.z = q.z0 - r;
        else p.z = q.z1 + r;
      }
    }
    if (!any) break;
  }
  return moved;
}

// The highest roof under a circle, out of the ones not above `reach` m: exactly those resolveCircle lets it onto.
// The ground, when there is none.
export function roofUnder(p: { x: number; z: number }, r: number, rects: readonly Rect[], reach: number): number {
  let best = groundAt(p.x, p.z);
  for (const { x0, x1, z0, z1, top } of rects) {
    if (p.x - x1 >= r || x0 - p.x >= r || p.z - z1 >= r || z0 - p.z >= r) continue;
    if (top === undefined || top > reach || top <= best) continue;
    const dx = p.x - Math.max(x0, Math.min(p.x, x1));
    const dz = p.z - Math.max(z0, Math.min(p.z, z1));
    if (dx * dx + dz * dz < r * r) best = top;
  }
  return best;
}

// How much of the way from a to b is free before the first rectangle, 0..1. Rectangles around `a` itself do not count.
export function clearShare(a: { x: number; z: number }, b: { x: number; z: number }, rects: readonly Rect[]): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let share = 1;
  for (const q of rects) {
    let t0 = -Infinity;
    let t1 = Infinity;
    for (const [from, d, lo, hi] of [[a.x, dx, q.x0, q.x1], [a.z, dz, q.z0, q.z1]] as const) {
      if (Math.abs(d) < 1e-9) {
        if (from <= lo || from >= hi) t1 = -Infinity; // beside it all the way
        continue;
      }
      t0 = Math.max(t0, Math.min((lo - from) / d, (hi - from) / d));
      t1 = Math.min(t1, Math.max((lo - from) / d, (hi - from) / d));
    }
    if (t0 < t1 && t0 >= 0 && t0 < share) share = t0;
  }
  return share;
}
