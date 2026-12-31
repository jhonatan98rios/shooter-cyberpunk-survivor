import { mulberry32 } from "../../core/math";

// The dunes: how high the sand is at any place. The wind blows from the city (-Z), so each dune has a long back towards it and
// a short steep face away from it, with a sharp crest between the two that winds and rises and falls. Around the ruins
// the sand lies flatter. Pure, so it is unit tested. Units: metres.

export const HALF = { x: 450, z: 350 }; // the line around the map
export const FINE = { x: 576, z: 480, step: 3 }; // half size of the part that is stored, and what the mesh is made of there. Beyond it the height is worked out each time

const DUNE = { length: 112, back: 0.68, height: [5, 18], base: 3 }; // back: share of a dune that is its back
const BEND = [{ over: 170, by: 46 }, { over: 62, by: 9 }]; // the crests wind: m between two bends, m to each side
const SWELL = { over: 230, by: 5 }; // the ground under them
const SMALL = { length: 31, height: 0.9 }; // small dunes on the backs of the large ones
const FLAT = 0.16; // share of a dune left in the middle of a group of ruins

export type Clearing = { x: number; z: number; r: number }; // flat within r m, dunes again from 1.5 r on

const GRID = 64;
const lattice = (() => {
  const rng = mulberry32(5023);
  return Float32Array.from({ length: GRID * GRID }, () => rng() * 2 - 1);
})();
const ease = (t: number) => t * t * (3 - 2 * t);
// Smooth noise, -1..1.
function noise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = ease(x - ix);
  const fz = ease(z - iz);
  const at = (a: number, b: number) => lattice[(b & (GRID - 1)) * GRID + (a & (GRID - 1))];
  const top = at(ix, iz) + (at(ix + 1, iz) - at(ix, iz)) * fx;
  const low = at(ix, iz + 1) + (at(ix + 1, iz + 1) - at(ix, iz + 1)) * fx;
  return top + (low - top) * fz;
}

// Across a dune, along the wind: 0 at its foot, 1 on the crest. The back is round at the foot, the crest is an edge.
function profile(t: number, back: number): number {
  return t < back ? Math.sin((t / back) * (Math.PI / 2)) ** 1.6 : ease(1 - (t - back) / (1 - back)) ** 0.9;
}
const wrap = (v: number) => v - Math.floor(v);

export function duneHeight(x: number, z: number, clearings: readonly Clearing[]): number {
  let along = z;
  for (const { over, by } of BEND) along += noise(x / over + 7.3, z / (over * 2.4)) * by;
  const row = Math.floor(along / DUNE.length);
  const mix = noise(x / 140 + row * 13.7, row * 5.1 + 0.5) * 0.5 + 0.5; // each crest has its high and low parts
  // no step where one dune ends and the next begins: both are 0 there
  const large = profile(wrap(along / DUNE.length), DUNE.back) * (DUNE.height[0] + (DUNE.height[1] - DUNE.height[0]) * mix);
  const small = profile(wrap((along + x * 0.35 + noise(x / 40, z / 40) * 8) / SMALL.length), 0.65) * SMALL.height;
  let share = 1;
  for (const c of clearings) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r * 1.5) share = Math.min(share, FLAT + (1 - FLAT) * ease(Math.max(0, (d - c.r) / (c.r * 0.5))));
  }
  return DUNE.base + (large + small) * share + (noise(x / SWELL.over, z / SWELL.over + 31) + 1) * SWELL.by * (0.4 + 0.6 * share);
}

// The same, stored on a grid and read as the two triangles the mesh has in every cell: feet stand exactly on what one sees.
export function createDunes(clearings: readonly Clearing[]): (x: number, z: number) => number {
  const { step } = FINE;
  const nx = (2 * FINE.x) / step + 1;
  const nz = (2 * FINE.z) / step + 1;
  let grid: Float32Array | null = null;
  const bake = () => {
    const g = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = duneHeight(i * step - FINE.x, j * step - FINE.z, clearings);
    return g;
  };
  return (x, z) => {
    const u = (x + FINE.x) / step;
    const v = (z + FINE.z) / step;
    if (!(u >= 0 && v >= 0 && u <= nx - 1 && v <= nz - 1)) return duneHeight(x, z, clearings);
    grid ??= bake();
    const i = Math.min(nx - 2, Math.floor(u));
    const j = Math.min(nz - 2, Math.floor(v));
    const [a, b] = [u - i, v - j];
    const at = j * nx + i;
    const [h00, h10, h01, h11] = [grid[at], grid[at + 1], grid[at + nx], grid[at + nx + 1]];
    return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
  };
}
