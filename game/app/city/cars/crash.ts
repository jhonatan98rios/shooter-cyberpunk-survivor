import { CRASH } from "../config/cars";
import type { Car } from "./car";

// Two cars that touch: takes them apart and shares the blow between them, by their mass. Pure: motion.ts calls it.

// n: unit vector from b to a, the way a is pushed. depth: m they overlap.
type Contact = { nx: number; nz: number; depth: number };

// Where the bodies overlap the most, null if they do not.
function contact(a: Car, b: Car): Contact | null {
  if (Math.hypot(a.x - b.x, a.z - b.z) >= a.type.half.z + b.type.half.z) return null;
  let best: Contact | null = null;
  for (const p of a.circles()) {
    for (const q of b.circles()) {
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const d = Math.hypot(dx, dz);
      const depth = p.r + q.r - d;
      if (depth <= 0 || d < 1e-6 || (best && depth <= best.depth)) continue;
      best = { nx: dx / d, nz: dz / d, depth };
    }
  }
  return best;
}

// The speed (m/s) at which they ran into each other, 0 if they only touch; null if they are apart.
export function crash(a: Car, b: Car): number | null {
  const c = contact(a, b);
  if (!c) return null;
  const { nx, nz } = c;
  a.x += (nx * c.depth) / 2;
  a.z += (nz * c.depth) / 2;
  b.x -= (nx * c.depth) / 2;
  b.z -= (nz * c.depth) / 2;

  const closing = -((a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
  if (closing <= 0) return 0;
  const bounce = closing < CRASH.bounceFrom ? 0 : CRASH.bounce;
  const j = ((1 + bounce) * closing) / (1 / a.type.mass + 1 / b.type.mass); // kg m/s
  a.vx += (nx * j) / a.type.mass;
  a.vz += (nz * j) / a.type.mass;
  b.vx -= (nx * j) / b.type.mass;
  b.vz -= (nz * j) / b.type.mass;
  return closing;
}
