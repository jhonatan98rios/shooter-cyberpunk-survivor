import { CRASH } from "../config/cars";
import type { Car } from "./car";

// Two cars that touch: takes them apart and shares the blow between them, by their mass. A blow away from the
// middle of a car also spins it. Pure: motion.ts calls it.

// n: unit vector from b to a, the way a is pushed. depth: m they overlap. x, z: where they touch.
type Contact = { nx: number; nz: number; depth: number; x: number; z: number };

// Health a car loses in a crash at `speed` (m/s).
export function crashDamage(speed: number): number {
  return speed < CRASH.minSpeed ? 0 : CRASH.damage * speed * speed;
}

// Health its driver loses in it.
export function driverDamage(speed: number): number {
  const { minSpeed, damage } = CRASH.driver;
  return speed < minSpeed ? 0 : damage * speed * speed;
}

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
      const reach = q.r - depth / 2; // from q to the middle of the overlap
      best = { nx: dx / d, nz: dz / d, depth, x: q.x + (dx / d) * reach, z: q.z + (dz / d) * reach };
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

  const closing = -approach(a, b, c, nx, nz);
  if (closing <= 0) return 0;
  const bounce = closing < CRASH.bounceFrom ? 0 : CRASH.bounce;
  const j = ((1 + bounce) * closing) / give(a, b, c, nx, nz); // kg m/s
  // the bodies also rub along each other, at most `friction` times as hard as they press
  const slide = approach(a, b, c, -nz, nx);
  const rub = Math.max(-CRASH.friction * j, Math.min(CRASH.friction * j, -slide / give(a, b, c, -nz, nx)));
  const jx = nx * j - nz * rub;
  const jz = nz * j + nx * rub;
  a.hit(c, jx, jz);
  b.hit(c, -jx, -jz);
  if (closing >= CRASH.loose.from) a.loose = b.loose = CRASH.loose.time;
  return closing;
}

// m/s at which the touching points of a and b move apart along the unit vector (ux, uz).
function approach(a: Car, b: Car, at: Contact, ux: number, uz: number): number {
  const p = a.velocityAt(at);
  const q = b.velocityAt(at);
  return (p.x - q.x) * ux + (p.z - q.z) * uz;
}

// m/s they part for each kg m/s of a blow along (ux, uz): less mass, or a blow farther from the middle, gives more.
function give(a: Car, b: Car, at: Contact, ux: number, uz: number): number {
  const of = (c: Car) => 1 / c.type.mass + ((at.z - c.z) * ux - (at.x - c.x) * uz) ** 2 / c.inertia;
  return of(a) + of(b);
}
