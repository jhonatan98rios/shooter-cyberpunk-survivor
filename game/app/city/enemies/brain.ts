import { resolveCircle, type Rect } from "../core/collision";
import { randIn, turnToward } from "../core/math";
import type { Enemy } from "./enemy";
import { PATROL } from "../config/patrols";
import { hasLineOfSight, type Nav } from "./nav";

// What a living enemy does each frame. Three states (`e.state`), a plain switch:
//   chase   no line of sight to the target, or still farther than stopDist: walk toward it.
//   engage  line of sight and inside stopDist: stand and shoot, with short side steps (strafing).
//   idle    the target is dead: stand.
// One with a post (enemy.ts Post) goes there and shoots from it, without side steps, until it is no use any more:
// it no longer hides him, the target is out of his range, or has been out of sight for a while. Then he is like the rest.
// It never shoots by itself: it says whether it wants to (the squad does the raycast and reports back
// with `enemy.shotDone`). He only wants to while he holds a turn (fire-turns.ts); `ready` says he could use one.
// Chasing: with a clear line to the target he walks at it, at his own flank offset to one side so a squad does
// not walk in a single file. Otherwise he follows the junctions that `findPath` gives (nav.ts); with none left
// and still no line (a target in an alley or behind a fence) he walks along his road to the point level with it.
// Separation and the circle-vs-rectangle slide stay on as a safety. If he makes no progress for `stuckTime`
// he recalculates his route; after a second such period `e.stuck` is set.

export type TargetPoint = { x: number; z: number }; // ground position of the target

export function think(nav: Nav, e: Enemy, target: TargetPoint, targetAlive: boolean, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number): { dist: number; ready: boolean; wantsShot: boolean } {
  const t = e.type;
  const dist = Math.hypot(target.x - e.x, target.z - e.z);
  const los = hasLineOfSight(e, target, rects, t.radius);

  e.state = !targetAlive ? "idle" : los && dist <= t.stopDist ? "engage" : "chase";
  e.repathT -= dt;
  const post = targetAlive ? keepPost(e, target, dist, los, dt) : null;
  if (post) e.state = Math.hypot(post.x - e.x, post.z - e.z) > POST_REACHED ? "chase" : "engage";

  let goal: TargetPoint = target; // where he faces
  switch (e.state) {
    case "chase":
      e.strafeDir = 0;
      goal = post ?? chaseGoal(nav, e, target, dist, los, rects);
      walk(e, goal, t.walkSpeed, others, rects, dt);
      break;
    case "engage":
      if (post) e.strafeDir = 0;
      else strafe(e, target, dist, others, rects, dt);
      break;
    case "idle":
      e.strafeDir = 0;
      break;
  }
  if (Math.hypot(goal.x - e.x, goal.z - e.z) < 0.1) goal = target; // standing on the goal: face the target
  e.yaw = turnToward(e.yaw, Math.atan2(goal.x - e.x, goal.z - e.z), t.turnRate * dt);

  // Stuck check: every stuckTime seconds of chasing he must have covered some ground. Not when he is in a
  // position to shoot (in range, in sight): waiting behind a comrade there is not being lost.
  if (e.state !== "chase" || (los && dist <= t.fireRange)) {
    e.stuckT = 0;
    e.stuckWarn = e.stuck = false;
  } else {
    if (e.stuckT === 0) {
      e.stuckX = e.x;
      e.stuckZ = e.z;
    }
    e.stuckT += dt;
    if (e.stuckT >= t.stuckTime) {
      e.stuckT = 0;
      if (Math.hypot(e.x - e.stuckX, e.z - e.stuckZ) < t.stuckProgress) {
        e.stuck = e.stuckWarn; // second period in a row
        e.stuckWarn = true;
        e.repathT = 0; // try a fresh route right away
      } else {
        e.stuckWarn = e.stuck = false;
      }
    }
  }

  e.shootT -= dt;
  e.aimT -= dt;
  const inRange = targetAlive && dist <= t.fireRange;
  return { dist, ready: inRange && los, wantsShot: inRange && e.turnT > 0 && e.shootT <= 0 };
}

const POST_REACHED = 0.35; // m

// Where his post is, null if he has none (any more).
function keepPost(e: Enemy, target: TargetPoint, dist: number, los: boolean, dt: number): TargetPoint | null {
  e.postT = los ? 0 : e.postT + dt;
  const p = e.post && dist <= e.type.fireRange && e.postT < PATROL.hiddenTime ? e.post(target) : null;
  if (!p) e.post = null;
  return p;
}

// The point a chasing enemy walks to.
function chaseGoal(nav: Nav, e: Enemy, target: TargetPoint, dist: number, los: boolean, rects: Rect[]): TargetPoint {
  const t = e.type;
  if (los) {
    // In the open: aim at a point `flank` metres to the side of the target, perpendicular to the approach.
    // If that point is not in sight (a wall beside the target), aim at the target itself.
    if (dist < 1e-4) return target;
    const side = { x: target.x + ((target.z - e.z) / dist) * e.flank, z: target.z - ((target.x - e.x) / dist) * e.flank };
    return hasLineOfSight(e, side, rects, t.radius) ? side : target;
  }

  if (e.repathT <= 0) {
    e.path = nav.findPath(e, target);
    e.pathIdx = 0;
    e.repathT = t.repathInterval;
  }
  // A waypoint is done when he is within waypointRadius of it, or when he is already past it, inside the
  // corridor of the leg to the next one (a new route near a junction must not send him back to its centre).
  for (let w = e.path[e.pathIdx], next = e.path[e.pathIdx + 1]; w; w = e.path[e.pathIdx], next = e.path[e.pathIdx + 1]) {
    let past = false;
    if (next) {
      const lx = next.x - w.x;
      const lz = next.z - w.z;
      const along = ((e.x - w.x) * lx + (e.z - w.z) * lz) / Math.hypot(lx, lz);
      const across = Math.abs((e.x - w.x) * lz - (e.z - w.z) * lx) / Math.hypot(lx, lz);
      past = along > 0 && across < 2 * t.waypointRadius;
    }
    if (!past && Math.hypot(w.x - e.x, w.z - e.z) >= t.waypointRadius) break;
    e.pathIdx++;
  }
  if (e.pathIdx < e.path.length) return e.path[e.pathIdx];

  // No junctions to follow and still no line of sight: along the road to the point level with the target
  // (walking straight at it would only push him against the obstacle). He waits there; the stuck check
  // moves him if the target does not come into sight.
  return nav.roadPoint(target);
}

// Standing and shooting, with side steps: a step of `strafe.time` one way (random side), then a pause of
// `strafe.pause`, and so on. A step that does not get anywhere (a wall, a comrade) ends at once.
function strafe(e: Enemy, target: TargetPoint, dist: number, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number) {
  const S = e.type.strafe;
  e.strafeT -= dt;
  if (e.strafeT <= 0) {
    e.strafeDir = e.strafeDir ? 0 : e.rng() < 0.5 ? -1 : 1;
    e.strafeT = randIn(e.strafeDir ? S.time : S.pause, e.rng);
  }
  if (!e.strafeDir || dist < 1e-4) return;

  const x = e.x;
  const z = e.z;
  const step = S.speed * dt;
  const goal = { x: x + ((target.z - z) / dist) * e.strafeDir * step, z: z - ((target.x - x) / dist) * e.strafeDir * step }; // perpendicular to the direction to the target
  walk(e, goal, S.speed, others, rects, dt);
  if (Math.hypot(e.x - x, e.z - z) < step * 0.5) {
    e.strafeDir = 0;
    e.strafeT = randIn(S.pause, e.rng);
  }
}

// One step toward `goal` at `speed`, pushed away from neighbours and out of buildings.
function walk(e: Enemy, goal: TargetPoint, speed: number, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number) {
  const t = e.type;
  const dx = goal.x - e.x;
  const dz = goal.z - e.z;
  const gd = Math.hypot(dx, dz);
  if (gd < 1e-4) return;
  const step = Math.min(speed * dt, gd); // never past the goal
  const q = { x: e.x + (dx / gd) * step, z: e.z + (dz / gd) * step };
  for (const o of others) {
    if (!o || o === e || o.dead) continue;
    const ox = q.x - o.x;
    const oz = q.z - o.z;
    const od = Math.hypot(ox, oz);
    if (od < t.separation && od > 1e-4) {
      q.x += (ox / od) * (t.separation - od) * 0.5;
      q.z += (oz / od) * (t.separation - od) * 0.5;
    }
  }
  resolveCircle(q, t.radius, rects);
  e.x = q.x;
  e.z = q.z;
}
