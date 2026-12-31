import type { Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { rand } from "../core/math";
import { EYES } from "./enemy";
import { hasLineOfSight, type Nav, type Point, type Road, type Sight } from "./nav";
import type { EnemyType } from "./types";

type Spawn = EnemyType["spawn"];

// A spawn point is acceptable when the player cannot see it and it is a sensible walk away.
// - Hidden: no clear 2D line from the player (a building, fence or wall in between), or the point is
//   outside the player's view cone, i.e. the angle between his facing and the direction to the point is
//   larger than `S.hideAngle`. That angle is the horizontal half field of view (about 51 degrees for the
//   70 degree vertical FOV on a 16:9 screen) plus a margin.
// - Distance: the walking distance (nav.ts `pathLength`, through the junctions) is at least `S.dist` (never
//   pops up next to him) and at most `S.maxPath` (not minutes of walking), and the straight distance is at
//   most `S.maxDist` (the leash would respawn it at once if it were farther).
// Pure: no scene access, so it is unit tested.
export function isSpawnAcceptable(nav: Nav, p: Point, target: Point, facing: Point, S: Spawn, rects: readonly Rect[], walkTo = (to: Point) => nav.pathLength(target, to)): boolean {
  const walk = walkTo(p);
  if (walk < S.dist || walk > S.maxPath || Math.hypot(p.x - target.x, p.z - target.z) > S.maxDist) return false;
  return !isInView(p, target, facing, S.hideAngle, rects);
}

// Could the player see somebody standing at `p`? True when the line is clear and `p` is inside his view cone.
// p.y: height of the eyes there, of somebody on the ground if missing.
export function isInView(p: Sight, target: Sight, facing: Point, hideAngle: number, rects: readonly Rect[]): boolean {
  if (!hasLineOfSight(target, { x: p.x, z: p.z, y: p.y ?? groundAt(p.x, p.z) + EYES }, rects)) return false;
  const f = Math.hypot(facing.x, facing.z);
  const d = Math.hypot(p.x - target.x, p.z - target.z);
  if (f < 1e-6 || d < 1e-6) return true; // looking straight up or down: the whole street counts as seen
  const cos = (facing.x * (p.x - target.x) + facing.z * (p.z - target.z)) / (f * d);
  return cos >= Math.cos(hideAngle);
}

// Where along `r` a spawn may be: inside the road, off its end margins.
const bounds = (r: Pick<Road, "min" | "max">, S: Spawn): [number, number] => [r.min + S.endMargin, r.max - S.endMargin];

// Where a squad member appears. Candidates are tried in this order, the first acceptable one
// (isSpawnAcceptable) wins, and at most `S.tries + (roads - 1) * S.roadSamples` of them are looked at:
// 0. With `lead` (the target is on the move): ahead of him on his road, the nearest that is hidden or farther than
//    `S.farView`, so that he walks into them.
// 1. On the road the target is on: `S.tries` of them, alternating ahead of him (the direction he faces
//    along the road) and behind him, `S.dist` + slot spacing + jitter away and then `S.scanStep` farther
//    for every pair, spread across the road axis. Past the road end a candidate stops at the end margin.
// 2. Only when none was acceptable (typically near a road end, looking down the long side, where every spot
//    on the road is in plain view): `S.roadSamples` points on each other road, nearest by road first. They are
//    level with the target on that road, then a spawn distance on either side of that. Buildings between the
//    roads usually hide them.
// 3. When nothing is acceptable, the farthest candidate by road that is still within `S.maxPath` and `S.maxDist`.
export function spawnPoint(
  nav: Nav,
  target: Point,
  facing: Point,
  slot: number,
  S: Spawn,
  rng: () => number = Math.random,
  rects: readonly Rect[] = [],
  lead = false,
): Point {
  const road = nav.nearestRoad(target.x, target.z);
  const alongX = road.axis === "x";
  const at = (r: Pick<Road, "axis" | "centre" | "half">, along: number): Point => {
    const spread = Math.min(S.zSpread, r.half); // an alley is narrower
    const across = r.centre + rand(-spread, spread, rng);
    return r.axis === "x" ? { x: along, z: across } : { x: across, z: along };
  };

  // One search of the map for all candidates: on a map with many roads one for each would freeze the game.
  let measured: ((to: Point) => number) | undefined;
  const walkTo = (p: Point) => (measured ??= nav.measure(target))(p);
  const acceptable = (p: Point) => isSpawnAcceptable(nav, p, target, facing, S, rects, walkTo);

  const fallback = { p: target, score: -Infinity };
  // a candidate within the limits always beats one beyond them; among those, the farther by road wins
  const consider = (p: Point) => {
    const walk = walkTo(p);
    const away = Math.hypot(p.x - target.x, p.z - target.z);
    const score = walk <= S.maxPath && away <= S.maxDist ? walk : -walk;
    if (score > fallback.score) {
      fallback.score = score;
      fallback.p = p;
    }
  };

  // 1. the target's own road
  const [lo, hi] = bounds(road, S);
  const pos = alongX ? target.x : target.z;
  const ahead = Math.sign(alongX ? facing.x : facing.z) || 1;
  if (lead) {
    for (let i = 0; i < S.tries / 2; i++) {
      const along = pos + ahead * (S.dist + slot * S.slotSpacing + rand(0, S.jitter, rng) + i * S.scanStep);
      if (along < lo || along > hi) break; // the road ends here
      const p = at(road, along);
      if (Math.abs(along - pos) >= S.farView || acceptable(p)) return p;
    }
  }
  for (let i = 0; i < S.tries; i++) {
    const side = i % 2 === 0 ? ahead : -ahead;
    const offset = S.dist + slot * S.slotSpacing + rand(0, S.jitter, rng) + Math.floor(i / 2) * S.scanStep;
    const p = at(road, Math.min(hi, Math.max(lo, pos + side * offset)));
    if (acceptable(p)) return p;
    consider(p);
  }

  // 2. the other roads, nearest first
  const others: { p: Point; len: number }[] = [];
  for (const r of nav.roads) {
    if (r === road) continue;
    const [rlo, rhi] = bounds(r, S);
    const level = r.axis === "x" ? target.x : target.z;
    const step = S.dist + slot * S.slotSpacing + rand(0, S.jitter, rng);
    for (let k = 0; k < S.roadSamples; k++) {
      const offset = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step; // 0, +step, -step, +2 steps, ...
      const p = at(r, Math.min(rhi, Math.max(rlo, level + offset)));
      others.push({ p, len: walkTo(p) });
    }
  }
  others.sort((a, b) => a.len - b.len);
  for (const { p } of others) {
    if (acceptable(p)) return p;
    consider(p);
  }
  return fallback.p;
}
