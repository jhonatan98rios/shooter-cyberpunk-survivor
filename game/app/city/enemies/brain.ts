import { resolveCircle, roofUnder, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { randIn, turnToward } from "../core/math";
import { EYES, STEP_UP, type Enemy } from "./enemy";
import { PATROL } from "../config/patrols";
import { hasLineOfSight, type Nav } from "./nav";
import type { Roofs, Step } from "./roofs";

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
// and still no line (a target in an alley or behind a fence) he walks along his road to the point level with it, or around
// what hides it if that is only something low.
// Separation and the circle-vs-rectangle slide stay on as a safety. If he makes no progress for `stuckTime`
// he recalculates his route; after a second such period `e.stuck` is set.
// Target on a roof (roofs.ts): whoever can jump climbs after him and shoots on the way; the others stay below, spread
// around the house, and shoot from wherever they see him. One on a roof whose target is on the street comes down.

export type TargetPoint = { x: number; z: number; y?: number }; // position of the target. y: of its eyes

export function think(nav: Nav, e: Enemy, target: TargetPoint, targetAlive: boolean, others: readonly (Enemy | undefined)[], rects: Rect[], dt: number, roofs?: Roofs): { dist: number; ready: boolean; wantsShot: boolean } {
  const t = e.type;
  const dist = Math.hypot(target.x - e.x, target.z - e.z);
  if (e.air) {
    e.shootT -= dt;
    e.aimT -= dt;
    e.stuckT = 0;
    return { dist, ready: false, wantsShot: false };
  }
  const los = hasLineOfSight({ x: e.x, z: e.z, y: e.feet + EYES }, target, rects, t.radius);

  const above = targetAlive && !!roofs?.prey();
  const high = e.above > STEP_UP; // he is on a roof himself
  e.repathT -= dt;
  const stays = high && los && dist <= t.stopDist;
  const step = t.leap === 0 || stays ? null : above ? climb(e, roofs!) : (high && targetAlive && roofs?.down(e, e.feet, t.radius)) || null;
  const below = above && !high && !step; // he stays there
  if (!step) e.way = null;
  else e.post = null;
  e.state = !targetAlive ? "idle" : !step && los && dist <= (below ? t.fireRange * BELOW.range : t.stopDist) ? "engage" : "chase";
  const post = targetAlive ? keepPost(e, target, dist, los, dt) : null;
  if (post) e.state = Math.hypot(post.x - e.x, post.z - e.z) > POST_REACHED ? "chase" : "engage";

  let goal: TargetPoint = target; // where he faces
  const waited = e.waiting;
  e.waiting = false;
  switch (e.state) {
    case "chase":
      e.strafeDir = 0;
      if (step) goal = step.leap && !high ? walkTo(nav, e, step.goal, rects) : step.goal;
      else if (high && !post) goal = los && !above ? target : nav.roadPoint(e); // down the shortest way
      else if (below && !post) {
        const place = besiege(nav, e, target);
        e.waiting = Math.hypot(place.x - e.x, place.z - e.z) < BELOW.near * (waited ? 2 : 1); // the target moves a little: he need not
        if (e.waiting) break;
        goal = walkTo(nav, e, place, rects);
      }
      else goal = post ?? chaseGoal(nav, e, target, dist, los, rects);
      if (e.detour.t > 0) {
        // a parked car in the way: sideways past it
        e.detour.t -= dt;
        const [dx, dz, side] = [goal.x - e.x, goal.z - e.z, e.detour.side];
        const d = Math.hypot(dx, dz);
        if (d > DETOUR.near) goal = { x: e.x + ((dx * DETOUR.ahead - dz * side) / d) * 2, z: e.z + ((dz * DETOUR.ahead + dx * side) / d) * 2 };
      }
      walk(e, goal, t.walkSpeed, others, rects, dt);
      if (step?.leap && Math.hypot(step.goal.x - e.x, step.goal.z - e.z) < TAKE_OFF) e.leap(step.leap);
      break;
    case "engage":
      if (post) e.strafeDir = 0;
      else strafe(e, target, dist, others, rects, dt);
      break;
    case "idle":
      e.strafeDir = 0;
      break;
  }
  const there = Math.hypot(goal.x - e.x, goal.z - e.z);
  if (there < 0.1 || (above && los && e.aimT > 0)) goal = target; // standing on the goal, or shooting: face the target
  e.yaw = turnToward(e.yaw, Math.atan2(goal.x - e.x, goal.z - e.z), t.turnRate * dt);

  // Stuck check: every stuckTime seconds of chasing he must have covered some ground. Not when he is in a
  // position to shoot (in range, in sight): waiting behind a comrade there is not being lost.
  if (e.state !== "chase" || (!step && los && dist <= t.fireRange) || e.waiting) {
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
        if (roofs?.any) e.detour = { t: DETOUR.time, side: -e.detour.side };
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
const DETOUR = { time: 1.2, near: 0.5, ahead: -0.3 }; // s; m from the goal where it is not worth it; share of the way ahead in it (back a little)
const TAKE_OFF = 0.7; // m from the spot where he jumps
const BELOW = { range: 0.8, near: 1.5, spread: 2 }; // share of his range he stands and shoots up from; m from his place that count as there; times his flank offset

// The next step up, or over the roofs. From the street the choice of a way stays until the next route.
function climb(e: Enemy, roofs: Roofs): Step | null {
  const t = e.type;
  if (e.above > STEP_UP) {
    e.way = null;
    return roofs.step(e, e.feet, t.radius, t.leap);
  }
  if (!e.way || e.repathT <= 0) e.way = roofs.step(e, e.feet, t.radius, t.leap);
  return e.way;
}

// Straight there if the way is free, else by the roads.
function walkTo(nav: Nav, e: Enemy, p: TargetPoint, rects: Rect[]): TargetPoint {
  if (!hasLineOfSight({ x: e.x, z: e.z }, p, rects, e.type.radius)) return chaseGoal(nav, e, p, 0, false, rects);
  if (e.repathT <= 0) e.repathT = e.type.repathInterval;
  return p;
}

// His place around the house of a target he cannot get at: most on the road next to it, every third one behind.
function besiege(nav: Nav, e: Enemy, target: TargetPoint): TargetPoint {
  const along = e.flank * BELOW.spread;
  const front = nav.nearestRoad(target.x, target.z);
  const off = (r: { axis: "x" | "z"; centre: number }) => Math.abs((r.axis === "x" ? target.z : target.x) - r.centre);
  const sides = nav.roads.filter((r) => r.axis === front.axis || r.half >= WIDE).sort((a, b) => b.half - a.half || off(a) - off(b));
  const wide = sides[0] ?? front;
  const road = e.slot % 3 === 2 ? front : wide;
  const at = (road.axis === "x" ? target.x : target.z) + along;
  const on = Math.min(road.max, Math.max(road.min, at));
  return road.axis === "x" ? { x: on, z: road.centre } : { x: road.centre, z: on };
}
const WIDE = 6; // m from the middle to the kerb: a street and not an alley

// Where his post is, null if he has none (any more).
function keepPost(e: Enemy, target: TargetPoint, dist: number, los: boolean, dt: number): TargetPoint | null {
  e.postT = los ? 0 : e.postT + dt;
  const p = e.post && dist <= e.type.fireRange && e.postT < PATROL.hiddenTime ? e.post(target) : null;
  if (!p) e.post = null;
  return p;
}

// Somebody crouching behind something low, like a skip, is out of sight from the middle of the road, and would be for ever:
// the nearest place to walk to from which he can be seen. Null when it is a building that hides him.
function aroundLow(e: Enemy, target: TargetPoint, rects: readonly Rect[]): TargetPoint | null {
  const high = rects.filter((r) => !r.ledge || r.top! > LOW.height);
  if (high.length === rects.length || !hasLineOfSight({ x: e.x, z: e.z, y: e.feet + EYES }, target, high, e.type.radius)) return null;
  let best: TargetPoint | null = null;
  let bestD = Infinity;
  for (const away of LOW.away) {
    for (let k = 0; k < LOW.around; k++) {
      const a = (k / LOW.around) * 2 * Math.PI;
      const p = { x: target.x + Math.sin(a) * away, z: target.z + Math.cos(a) * away };
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d >= bestD || !hasLineOfSight({ ...p, y: groundAt(p.x, p.z) + EYES }, target, rects, e.type.radius) || !hasLineOfSight({ x: e.x, z: e.z }, p, rects, e.type.radius)) continue;
      best = p;
      bestD = d;
    }
  }
  return best;
}
const LOW = { height: 2, away: [3, 6, 9, 12], around: 16 }; // m: what is not higher counts as low; m from the target, and places on each circle

// The point a chasing enemy walks to.
function chaseGoal(nav: Nav, e: Enemy, target: TargetPoint, dist: number, los: boolean, rects: Rect[]): TargetPoint {
  const t = e.type;
  if (los) {
    // First all the way to the place he was going to: at the edge of the cover the next step could hide the target again.
    if (e.around && Math.hypot(e.around.x - e.x, e.around.z - e.z) > POST_REACHED && hasLineOfSight({ ...e.around, y: groundAt(e.around.x, e.around.z) + EYES }, target, rects, t.radius)) return e.around;
    e.around = null;
    // In the open: aim at a point `flank` metres to the side of the target, perpendicular to the approach.
    // If that point is not in sight (a wall beside the target), aim at the target itself.
    if (dist < 1e-4) return target;
    const side = { x: target.x + ((target.z - e.z) / dist) * e.flank, z: target.z - ((target.x - e.x) / dist) * e.flank };
    return hasLineOfSight(e, side, rects, t.radius) ? side : target;
  }

  // only a hill in between, or a low wall he can walk past: over it
  if (hasLineOfSight({ x: e.x, z: e.z }, { x: target.x, z: target.z }, rects, t.radius)) return target;

  if (e.repathT <= 0) {
    e.path = nav.findPath(e, target);
    e.pathIdx = 0;
    e.repathT = t.repathInterval;
    e.around = aroundLow(e, target, rects);
  }
  if (e.around) return e.around; // before any junction: on the sidewalk the nearest road can be an alley, which would lead him back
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

  const { x, z } = e;
  const step = S.speed * dt;
  const goal = { x: x + ((target.z - z) / dist) * e.strafeDir * step, z: z - ((target.x - x) / dist) * e.strafeDir * step }; // perpendicular to the direction to the target
  walk(e, goal, S.speed, others, rects, dt);
  if (e.above > STEP_UP && roofUnder(e, 0.01, rects, e.feet + STEP_UP) < e.feet) Object.assign(e, { x, z }); // the edge of the roof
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
    if (!o || o === e || o.dead || Math.abs(o.feet - e.feet) > 2) continue;
    const ox = q.x - o.x;
    const oz = q.z - o.z;
    const od = Math.hypot(ox, oz);
    if (od < t.separation && od > 1e-4) {
      q.x += (ox / od) * (t.separation - od) * 0.5;
      q.z += (oz / od) * (t.separation - od) * 0.5;
    }
  }
  resolveCircle(q, t.radius, rects, e.feet + STEP_UP);
  e.x = q.x;
  e.z = q.z;
}
