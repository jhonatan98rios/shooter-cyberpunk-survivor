import type { Car } from "../cars/car";

// Finds the car between two points. Enemies ask it whether their bullets get through and whether they stand behind
// something, the player whether there is a car right in front of him. Cars are the boxes of their hitbox (hull and
// cabin), so a line can pass over the bonnet. Pure: no scene access, so it is unit tested.

export type P3 = { x: number; y: number; z: number };
export type CoverHit = { car: Car; distance: number; point: P3 }; // distance: m from the start of the line, 0 when it starts inside

// The first car on the way from `from` to `to`, null if it is clear.
export type Cover = (from: P3, to: P3) => CoverHit | null;

type Opts = {
  cars: readonly Car[]; // live
  ground?: (car: Car) => number; // m, how high it stands
  ignore?: () => Car | null; // the one the player drives: bullets for him are meant for it
};

export function createCover({ cars, ground = () => 0, ignore = () => null }: Opts): Cover {
  return (from, to) => {
    const skip = ignore();
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const flat2 = dx * dx + dz * dz;
    let share = Infinity; // of the way from `from` to `to`
    let car: Car | null = null;
    for (const c of cars) {
      if (c === skip || c.lying) continue;
      // far from the line: most of them
      const k = flat2 > 0 ? Math.min(1, Math.max(0, ((c.x - from.x) * dx + (c.z - from.z) * dz) / flat2)) : 0;
      const reach = c.type.half.x + c.type.half.z;
      if ((from.x + dx * k - c.x) ** 2 + (from.z + dz * k - c.z) ** 2 > reach * reach) continue;
      const s = enter(c, ground(c), from, to);
      if (s < share) {
        share = s;
        car = c;
      }
    }
    if (!car) return null;
    const dy = to.y - from.y;
    return { car, distance: share * Math.sqrt(flat2 + dy * dy), point: { x: from.x + dx * share, y: from.y + dy * share, z: from.z + dz * share } };
  };
}

// How much of the way is done where the line enters the car, 0..1; Infinity if it misses it.
function enter(car: Car, ground: number, from: P3, to: P3): number {
  const a = car.toLocal(from);
  const b = car.toLocal(to);
  let first = Infinity;
  for (const { size: [sx, sy, sz], y, z } of car.hitbox) {
    let t0 = 0;
    let t1 = 1;
    for (const [p, q, mid, half] of [[a.x, b.x, 0, sx / 2], [from.y, to.y, ground + y, sy / 2], [a.z, b.z, z, sz / 2]] as const) {
      const d = q - p;
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(p - mid) >= half) t1 = -1; // beside it all the way
        continue;
      }
      t0 = Math.max(t0, Math.min((mid - half - p) / d, (mid + half - p) / d));
      t1 = Math.min(t1, Math.max((mid - half - p) / d, (mid + half - p) / d));
    }
    if (t0 < t1) first = Math.min(first, t0);
  }
  return first;
}
