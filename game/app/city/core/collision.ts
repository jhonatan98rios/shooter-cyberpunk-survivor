// 2D collision on the ground plane: circles (people) against axis-aligned rectangles (buildings,
// fences, walls). Shared by the player and the enemies. No physics engine needed.

export type Rect = { x0: number; x1: number; z0: number; z1: number };

export function rectFromCentre(x: number, z: number, sx: number, sz: number): Rect {
  return { x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2 };
}

// Pushes a circle out of every rectangle it overlaps. Returns true if it moved.
export function resolveCircle(p: { x: number; z: number }, r: number, rects: Rect[]): boolean {
  let moved = false;
  for (let pass = 0; pass < 4; pass++) {
    let any = false;
    for (const q of rects) {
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
