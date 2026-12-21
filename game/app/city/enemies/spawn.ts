import { rand } from "../core/math";
import { nearestRoad, PLAY_HALF_X } from "../plan";
import type { EnemyType } from "./types";

// Where a squad member appears: on the road the target is on, `dist`+ metres ahead in the direction
// he faces (or behind him if ahead would leave the road), spread across the road axis.
// Pure: no scene access, so it is unit tested.
export function spawnPoint(
  target: { x: number; z: number },
  facing: { x: number; z: number },
  slot: number,
  S: EnemyType["spawn"],
  rng: () => number = Math.random,
): { x: number; z: number } {
  const road = nearestRoad(target.x, target.z);
  const alongX = road.axis === "x";
  let lo = road.min + S.endMargin;
  let hi = road.max - S.endMargin;
  if (alongX) {
    lo = Math.max(lo, -PLAY_HALF_X + S.endMargin);
    hi = Math.min(hi, PLAY_HALF_X - S.endMargin);
  }
  const pos = alongX ? target.x : target.z;
  const dir = Math.sign(alongX ? facing.x : facing.z) || 1;
  const offset = S.dist + slot * S.slotSpacing + rand(0, S.jitter, rng);
  let along = pos + dir * offset;
  if (along < lo || along > hi) along = pos - dir * offset; // would leave the road: spawn behind instead
  along = Math.min(hi, Math.max(lo, along));
  const across = road.centre + rand(-S.zSpread, S.zSpread, rng);
  return alongX ? { x: along, z: across } : { x: across, z: along };
}
