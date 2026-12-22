// What an explosion does to one thing near it. Pure: fx/explosions.ts sets them off, config/explosions.ts has the numbers.

export type Blast = {
  radius: number; // m
  damage: number; // at the centre
};

const EDGE = 0.3; // of what it does at the centre, at the edge of the radius

type P = { x: number; y: number; z: number };

// The damage something at `at` takes from a blast at `centre`; null out of its radius. Walls do not stop it.
export function blastAt(centre: P, at: P, { radius, damage }: Blast): { damage: number } | null {
  const distance = Math.hypot(at.x - centre.x, at.y - centre.y, at.z - centre.z);
  if (distance > radius) return null;
  const share = 1 - (1 - EDGE) * (distance / radius);
  return { damage: damage * share };
}
