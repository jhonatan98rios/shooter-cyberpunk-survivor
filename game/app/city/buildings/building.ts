import type * as THREE from "three";
import { BUILDINGS } from "../config/buildings";
import { blastAt, type Blast } from "../core/blast";
import type { Rect } from "../core/collision";
import type { Road } from "../enemies/nav";
import type { FallingBlock } from "./fall";

// The rules of buildings that take damage. Pure, so they are unit tested; buildings.ts puts them in the world.

type P = { x: number; y: number; z: number };
type Box = { min: P; max: P };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Is this point on or in the building? Bullets stop on its walls.
export const isAt = ({ min, max }: Box, p: P, margin = 0.3): boolean =>
  p.x > min.x - margin && p.x < max.x + margin && p.y > min.y - margin && p.y < max.y + margin && p.z > min.z - margin && p.z < max.z + margin;

// What an explosion takes from it, measured to its nearest wall.
export function blastDamage({ min, max }: Box, centre: P, blast: Blast): number {
  const near = { x: clamp(centre.x, min.x, max.x), y: clamp(centre.y, min.y, max.y), z: clamp(centre.z, min.z, max.z) };
  return blastAt(centre, near, blast)?.damage ?? 0;
}

// Does a car, as the circles it is made of, touch its walls? A little apart counts: the wall has just pushed it out.
export const isRammed = ({ min, max }: Box, circles: readonly { x: number; z: number; r: number }[]): boolean =>
  circles.some((c) => Math.hypot(c.x - clamp(c.x, min.x, max.x), c.z - clamp(c.z, min.z, max.z)) < c.r + 0.3);

// Half the size of a block along the world axes, however it is turned.
export function reach(b: Pick<FallingBlock, "block" | "rotation">, out: THREE.Vector3): THREE.Vector3 {
  const { x, y, z, w } = b.rotation;
  const h = b.block.half;
  return out.set(
    Math.abs(1 - 2 * (y * y + z * z)) * h.x + Math.abs(2 * (x * y - w * z)) * h.y + Math.abs(2 * (x * z + w * y)) * h.z,
    Math.abs(2 * (x * y + w * z)) * h.x + Math.abs(1 - 2 * (x * x + z * z)) * h.y + Math.abs(2 * (y * z - w * x)) * h.z,
    Math.abs(2 * (x * z - w * y)) * h.x + Math.abs(2 * (y * z + w * x)) * h.y + Math.abs(1 - 2 * (x * x + y * y)) * h.z,
  );
}

// Does this footprint reach more than `overlap` metres into one of the roads, sidewalks (this wide) included?
export function isOnStreet(r: Rect, roads: readonly Road[], sidewalk: number, overlap: number = BUILDINGS.street.overlap): boolean {
  return roads.some(({ axis, centre, min, max, half }) => {
    const [a0, a1, c0, c1] = axis === "x" ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1];
    return Math.min(a1, max) - Math.max(a0, min) > 0 && Math.min(c1, centre + half + sidewalk) - Math.max(c0, centre - half - sidewalk) > overlap;
  });
}

// Is somebody standing at (x, z), `radius` wide and with his feet `feet` m over the ground, under or in this block?
// `local` and `inverse` are scratch.
const BODY = [0.4, 1.7]; // m above his feet: where he is looked for
export function isUnder(b: FallingBlock, x: number, z: number, radius: number, local: THREE.Vector3, inverse: THREE.Quaternion, feet = 0): boolean {
  const { half } = b.block;
  const far = Math.hypot(half.x, half.y, half.z) + radius;
  if (Math.hypot(b.position.x - x, b.position.z - z) > far || b.position.y - far > feet + BODY[1] || b.position.y + far < feet) return false;
  inverse.copy(b.rotation).invert();
  return BODY.some((y) => {
    local.set(x, feet + y, z).sub(b.position).applyQuaternion(inverse);
    const k = 0.85; // the blocks do not fill their boxes
    return Math.abs(local.x) < half.x * k + radius && Math.abs(local.y) < half.y * k + radius && Math.abs(local.z) < half.z * k + radius;
  });
}
