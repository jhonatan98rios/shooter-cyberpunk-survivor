// What an explosion does to one thing near it. Pure: fx/explosions.ts sets them off, config/explosions.ts has the numbers.

export type Blast = {
  radius: number; // m
  damage: number; // at the centre
  push: number; // m/s it shoves at, at the centre: he slides about a third of that in metres (core/pushback.ts)
};

const EDGE = 0.3; // of what it does at the centre, at the edge of the radius

export type BlastHit = { damage: number; push: { x: number; z: number } }; // push: m/s, away from the centre

type P = { x: number; y: number; z: number };

// What something at `at` gets from a blast at `centre`; null out of its radius. Walls do not stop it.
export function blastAt(centre: P, at: P, { radius, damage, push }: Blast): BlastHit | null {
  const dx = at.x - centre.x;
  const dz = at.z - centre.z;
  const distance = Math.hypot(dx, at.y - centre.y, dz);
  if (distance > radius) return null;
  const share = 1 - (1 - EDGE) * (distance / radius);
  const flat = Math.hypot(dx, dz);
  const v = flat > 0 ? (push * share) / flat : 0; // right on top of it: no side to go to
  return { damage: damage * share, push: { x: dx * v, z: dz * v } };
}
