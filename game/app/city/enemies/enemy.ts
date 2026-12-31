import { PLAYER } from "../config/player";
import { roofUnder, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import type { HitResult } from "../core/hits";
import { randIn } from "../core/math";
import { Pushback } from "../core/pushback";
import type { Point } from "./nav";
import type { Leap, Step } from "./roofs";
import type { ClipKey, EnemyType } from "./types";

// One enemy's state and rules: where it is, its health, its shooting timers. No Three.js here:
// brain.ts decides what it does, view.ts draws it, squad.ts keeps the group.

// What he is doing (brain.ts sets it every frame): walking toward the target, standing and shooting it, or nothing (target dead).
export type EnemyState = "chase" | "engage" | "idle";

// Multipliers on what the class gives.
export type Boost = { health: number; damage: number };
// A place he keeps while it is any good, behind something: where it is now, null once it no longer hides him from `target`.
export type Post = (target: Point) => Point | null;
const NO_BOOST: Boost = { health: 1, damage: 1 };

export const EYES = 1.4; // m over his feet: where he looks and shoots from
export const STEP_UP = PLAYER.jump.step; // m he gets up without a jump
const STEP_DOWN = 0.25; // m the ground may drop from one frame to the next without him falling
const GRAVITY = PLAYER.jump.gravity;
const OVER = 0.8; // m a jump clears the higher of its two ends by

export class Enemy {
  readonly type: EnemyType;
  readonly slot: number;
  readonly rng: () => number; // 0..1; pass a seeded one for repeatable tests
  x = 0;
  z = 0;
  yaw = 0; // radians, 0 faces +Z
  feet = 0; // m, as high as they are: on the ground, on a roof or in the air
  air = false; // jumping or falling: fly() moves him, he does nothing else
  private vy = 0; // m/s, up
  private jump: (Leap & { from: Point; feet: number; t: number; time: number }) | null = null; // t, time: s of it done, and in all
  hp: number;
  readonly damage: number; // per hit on the target
  hurt = false; // the player has hit him
  dead = false;
  deadT = 0; // s since death
  down = false; // knocked over by a car or a blast, alive: he does nothing until he is up again
  private downT = 0; // s since then
  private fallTime: number; // s his fall takes: slower when he is shot than when something throws him over
  readonly push = new Pushback(); // shoves from cars and blasts; works standing, down or dead
  state: EnemyState = "chase";
  shootT: number; // s until the next shot attempt
  aimT = 0; // s left in the shooting pose after a clear shot

  // Taking turns (fire-turns.ts): he only shoots while he holds one
  turnT = 0; // s left in his turn, 0 without one
  restT = 0; // s until he may be picked first again

  // Strafing (brain.ts): while engaged he alternates side steps and pauses
  strafeDir: -1 | 0 | 1 = 0; // 0 standing, else which side (relative to the direction to the target)
  strafeT: number; // s left in the current step or pause
  readonly flank: number; // m: lateral offset of the goal while he walks in the open; signed, fixed per slot

  // Navigation (brain.ts): junctions to walk through while the target is out of sight
  path: Point[] = [];
  pathIdx = 0; // next waypoint in `path`
  around: { x: number; z: number } | null = null; // where the target can be seen from, when something low hides it
  repathT: number; // s until the route is recalculated (staggered per slot)
  stuckT = 0; // s into the current progress check
  stuckX = 0; // where the check started
  stuckZ = 0;
  waiting = false; // brain.ts: he chases, but stands where he was sent to
  detour = { t: 0, side: 1 }; // brain.ts: s he still walks around something, and on which side
  stuckWarn = false; // the last check found no progress
  stuck = false; // two checks in a row found no progress: the squad moves him
  way: Step | null = null; // brain.ts: the way up he has chosen
  post: Post | null = null; // brain.ts: he goes there and shoots from there; dropped for good once it is no use
  postT = 0; // s there without seeing the target
  lostT = 0; // s spent beyond the leash without closing in
  private lastDist = Infinity;

  constructor(type: EnemyType, slot: number, rng: () => number = Math.random, boost: Boost = NO_BOOST) {
    this.type = type;
    this.slot = slot;
    this.rng = rng;
    this.fallTime = type.deathFall;
    this.hp = type.health * boost.health;
    this.damage = type.damage * boost.damage;
    this.shootT = randIn(type.firstShot, rng);
    this.strafeT = randIn(type.strafe.pause, rng);
    this.flank = (slot % 2 ? 1 : -1) * type.flank.spread * (0.5 + 0.5 * ((slot * 0.618) % 1)); // alternating sides, staggered magnitude
    this.repathT = type.repathInterval * ((slot * 0.618) % 1); // spread the slots so they do not all repath on one frame
  }

  // Puts him somewhere else, looking at `target`. Health and shooting stay as they are; the route starts over.
  place(p: Point, target: Point) {
    this.x = p.x;
    this.z = p.z;
    this.yaw = Math.atan2(target.x - p.x, target.z - p.z);
    this.path = [];
    this.pathIdx = 0;
    this.around = null;
    this.stuckT = this.lostT = this.detour.t = 0;
    this.stuckWarn = this.stuck = false;
    this.post = this.way = null;
    this.waiting = false;
    this.push.stop();
    this.lastDist = Infinity;
    this.feet = groundAt(p.x, p.z);
    this.vy = 0;
    this.air = false;
    this.jump = null;
  }

  // m his feet are above the ground: on a roof or in the air.
  get above(): number {
    return this.feet - groundAt(this.x, this.z);
  }

  // The super jump: up from here and down exactly there, over whatever is lower than its two ends.
  leap({ to, top, over = 0 }: Leap) {
    const peak = Math.max(this.feet, top, over && over + OVER) + OVER; // a ledge is close to one end, where he is lower
    this.vy = Math.sqrt(2 * GRAVITY * (peak - this.feet));
    this.jump = { to, top, from: { x: this.x, z: this.z }, feet: this.feet, t: 0, time: this.vy / GRAVITY + Math.sqrt((2 * (peak - top)) / GRAVITY) };
    this.air = true;
    this.strafeDir = 0;
    this.push.stop();
  }

  // Up and down, every frame, dead or alive: a jump goes on, and without a roof under him he falls.
  fly(dt: number, rects: readonly Rect[]) {
    const j = this.jump;
    if (j) {
      j.t = Math.min(j.time, j.t + dt);
      const k = j.t / j.time;
      this.x = j.from.x + (j.to.x - j.from.x) * k;
      this.z = j.from.z + (j.to.z - j.from.z) * k;
      this.yaw = Math.atan2(j.to.x - j.from.x, j.to.z - j.from.z);
      this.feet = j.feet + this.vy * j.t - (GRAVITY * j.t * j.t) / 2;
      if (k < 1) return;
      this.feet = j.top;
      this.jump = null;
      this.vy = 0;
    }
    const floor = roofUnder(this, this.type.radius, rects, this.feet + STEP_UP);
    if (this.feet > floor + (this.air ? 0 : STEP_DOWN)) {
      this.vy -= GRAVITY * dt;
      this.feet = Math.max(floor, this.feet + this.vy * dt);
    } else this.feet = floor;
    this.air = this.feet > floor;
    if (!this.air) this.vy = 0;
  }

  // Something stops his jump: he falls on from there.
  private breakLeap() {
    const j = this.jump;
    if (!j) return;
    this.push.add((j.to.x - j.from.x) / j.time, (j.to.z - j.from.z) / j.time);
    this.vy -= GRAVITY * j.t;
    this.jump = null;
  }

  // Call every frame with the distance to the target. True when he is no use where he is: stuck, or left behind.
  needsMove(dist: number, dt: number): boolean {
    if (dist <= this.type.leash) this.lostT = 0;
    else this.lostT = dist >= this.lastDist ? this.lostT + dt : Math.max(0, this.lostT - dt);
    this.lastDist = dist;
    return this.stuck || this.lostT > this.type.lostTime;
  }

  // A player bullet landed. Null if he was already dead.
  takeDamage(amount: number, part: "body" | "head"): HitResult | null {
    if (this.dead) return null;
    const head = part === "head";
    this.hurt = true;
    this.hp -= amount * (head ? this.type.headMul : 1);
    if (this.hp > 0) {
      this.shootT = Math.min(this.shootT, this.type.hitReaction); // a hit makes him answer
      return { head, killed: false };
    }
    this.breakLeap();
    this.deadT = this.fallTime * Math.sqrt(this.fall); // killed on the ground: he is already lying
    this.dead = true;
    this.down = false;
    return { head, killed: true };
  }

  // Thrown over by a shove of (vx, vz) m/s: he falls fast, on his back, away from what hit him. One it has just
  // killed falls the same way, for good.
  knockDown(vx: number, vz: number) {
    this.breakLeap();
    this.push.add(vx, vz);
    if (this.fall > 0) return; // on the ground already
    this.fallTime = this.type.knockdown.fall;
    if (vx || vz) this.yaw = Math.atan2(-vx, -vz);
    if (this.dead || this.down) return;
    this.down = true;
    this.downT = this.turnT = this.aimT = this.strafeDir = 0;
  }

  // Call every frame while he is down. True once he is getting up: he needs the room.
  recover(dt: number): boolean {
    const { time, rise } = this.type.knockdown;
    this.downT += dt;
    if (this.downT >= time + rise) {
      this.down = false;
      this.fallTime = this.type.deathFall;
    }
    return this.downT >= time;
  }

  // After a shot attempt: `fired` is false when a wall was in the way.
  shotDone(fired: boolean) {
    if (fired) {
      this.shootT = this.type.shotInterval * randIn(this.type.shotJitter, this.rng);
      this.aimT = this.type.aimPose;
    } else {
      this.shootT = this.type.blockedRetry; // look again soon
    }
  }

  get strafing(): boolean {
    return this.state === "engage" && this.strafeDir !== 0;
  }

  // Which animation fits what he is doing: walking (shooting if the pose is up), side steps always with the
  // walking-fire clip, standing in the shooting pose or not, nothing at all.
  clip(): ClipKey {
    const shooting = this.aimT > 0;
    if (this.state === "idle") return "idle";
    if (this.waiting) return shooting ? "fireIdle" : "idle";
    if (this.state === "chase") return shooting ? "fireWalk" : "walk";
    return this.strafing ? "fireWalk" : shooting ? "fireIdle" : "idle";
  }

  // 0 standing, 1 flat on the back.
  get fall(): number {
    const k = this.type.knockdown;
    const f = Math.min(1, this.down ? Math.min(this.downT / this.fallTime, (k.time + k.rise - this.downT) / k.rise) : this.deadT / this.fallTime);
    return f * f;
  }

  // The body has been on the ground long enough.
  get gone(): boolean {
    return this.dead && this.deadT > this.type.corpseTime;
  }
}

// Chance that one shot hits: falls with distance, and with the target's hitShare (0..1, core/target.ts).
export function hitChance(type: EnemyType, dist: number, share = 1): number {
  const c = type.hitChance;
  return Math.min(c.max, Math.max(c.min, c.base - dist * c.perMetre)) * share;
}
