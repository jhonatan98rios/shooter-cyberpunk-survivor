import { resolveCircle, type Rect } from "../core/collision";
import { turnToward } from "../core/math";
import type { Enemy } from "./enemy";
import { findPath, hasLineOfSight } from "./nav";

// What a living enemy does each frame: walk toward the target until it is close and in sight, and
// keep its shooting timers. It never shoots by itself: it says whether it wants to (the squad does
// the raycast and reports back with `enemy.shotDone`).
// Walking: with a clear line to the target it walks straight at it. Otherwise it follows the
// junctions that `findPath` gives (nav.ts), and walks straight again once the target is in sight.
// Separation and the circle-vs-rectangle slide stay on as a safety. If it makes no progress for
// `stuckTime` it recalculates its route; after a second such period `e.stuck` is set.

export type TargetPoint = { x: number; z: number }; // ground position of the target

const STUCK_PROGRESS = 0.5; // m that must be covered per stuckTime

export function think(e: Enemy, target: TargetPoint, targetAlive: boolean, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number): { dist: number; wantsShot: boolean } {
  const t = e.type;
  const dist = Math.hypot(target.x - e.x, target.z - e.z);
  const los = hasLineOfSight(e, target, rects, t.radius);

  // He stops only when he is close AND can see the target.
  e.moving = targetAlive && (dist > t.stopDist || !los);

  // where to walk: the target, or the next junction on the way to it
  let goal: TargetPoint = target;
  e.repathT -= dt;
  if (e.moving && !los) {
    if (e.repathT <= 0) {
      e.path = findPath(e, target);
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
    if (e.pathIdx < e.path.length) goal = e.path[e.pathIdx];
  }
  const dx = goal.x - e.x;
  const dz = goal.z - e.z;
  const gd = Math.hypot(dx, dz);
  e.yaw = turnToward(e.yaw, Math.atan2(dx, dz), t.turnRate * dt);

  if (e.moving && gd > 1e-4) {
    const q = { x: e.x + (dx / gd) * t.walkSpeed * dt, z: e.z + (dz / gd) * t.walkSpeed * dt };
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

  // Stuck check: every stuckTime seconds of walking he must have covered some ground. Not when he is in a
  // position to shoot (in range, in sight): waiting behind a comrade there is not being lost.
  if (!e.moving || (los && dist <= t.fireRange)) {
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
      if (Math.hypot(e.x - e.stuckX, e.z - e.stuckZ) < STUCK_PROGRESS) {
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
  return { dist, wantsShot: targetAlive && dist <= t.fireRange && e.shootT <= 0 };
}
