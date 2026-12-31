// How high the ground is, for everything that stands on it. The streets of the city are flat, at 0; a map with hills gives
// its own height (CityMap.ground), and the game sets it before it builds anything. One for the whole page, as there is
// one game at a time: people, cars, drones and lights all ask here. Pure, no Three.js. Units: metres.

export type Ground = (x: number, z: number) => number;

let hills: Ground | null = null;

export const setGround = (g: Ground | null) => {
  hills = g;
};

export const groundAt: Ground = (x, z) => (hills ? hills(x, z) : 0);

type Eye = { x: number; y?: number; z: number };
const LOOK = { step: 5, most: 24 }; // m between two looks at the ground, and how many at most

// Is there a hill between two eyes? Never on flat ground, or without the height of both.
export function hillBetween(a: Eye, b: Eye): boolean {
  if (!hills || a.y === undefined || b.y === undefined) return false;
  const n = Math.min(LOOK.most, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / LOOK.step));
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (hills(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) > a.y + (b.y - a.y) * k) return true;
  }
  return false;
}

// The slope there, as a unit vector that points out of the ground. across: m between the places it is measured at.
export function groundNormal(x: number, z: number, across = 1.5): { x: number; y: number; z: number } {
  if (!hills) return { x: 0, y: 1, z: 0 };
  const dx = (hills(x - across, z) - hills(x + across, z)) / (2 * across);
  const dz = (hills(x, z - across) - hills(x, z + across)) / (2 * across);
  const l = Math.hypot(dx, 1, dz);
  return { x: dx / l, y: 1 / l, z: dz / l };
}
