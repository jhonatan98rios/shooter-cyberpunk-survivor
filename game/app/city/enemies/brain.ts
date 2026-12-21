import { resolveCircle, type Rect } from "../core/collision";
import { turnToward } from "../core/math";
import type { Enemy } from "./enemy";

// What a living enemy does each frame: face the target, walk toward it until close, keep its
// shooting timers. It never shoots by itself: it says whether it wants to (the squad does the
// raycast and reports back with `enemy.shotDone`). No pathfinding yet: it slides along buildings
// through the same circle-vs-rectangle collision the player uses.

export type TargetPoint = { x: number; z: number }; // ground position of the target

export function think(e: Enemy, target: TargetPoint, targetAlive: boolean, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number): { dist: number; wantsShot: boolean } {
  const t = e.type;
  const dx = target.x - e.x;
  const dz = target.z - e.z;
  const dist = Math.hypot(dx, dz);
  e.yaw = turnToward(e.yaw, Math.atan2(dx, dz), t.turnRate * dt);

  e.moving = targetAlive && dist > t.stopDist;
  if (e.moving) {
    const q = { x: e.x + (dx / dist) * t.walkSpeed * dt, z: e.z + (dz / dist) * t.walkSpeed * dt };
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

  e.shootT -= dt;
  e.aimT -= dt;
  return { dist, wantsShot: targetAlive && dist <= t.fireRange && e.shootT <= 0 };
}
