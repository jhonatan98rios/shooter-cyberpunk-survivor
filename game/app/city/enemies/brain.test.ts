import { describe, expect, test } from "bun:test";
import { TROOPER } from "../config/enemies";
import { PATROL } from "../config/patrols";
import { mulberry32 } from "../core/math";
import { rectFromCentre, type Rect } from "../core/collision";
import { AV2_Z, FENCES, LOTS, NAV } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { hasLineOfSight } from "./nav";
import type { EnemyType } from "./types";

// Most tests want a plain walk straight at the target, so the default type has no flank offset.
const STRAIGHT: EnemyType = { ...TROOPER, flank: { spread: 0 } };
const enemyAt = (x: number, z: number, type: EnemyType = STRAIGHT, slot = 0, rng: () => number = mulberry32(3)) => {
  const e = new Enemy(type, slot, rng);
  e.x = x;
  e.z = z;
  e.turnT = 1; // may shoot
  return e;
};

describe("think", () => {
  test("walks toward a far target at walkSpeed", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0; // already facing +Z
    const r = think(NAV, e, { x: 0, z: 50 }, true, [], [], 1);
    expect(r.dist).toBeCloseTo(50);
    expect(e.state).toBe("chase");
    expect(e.z).toBeCloseTo(TROOPER.walkSpeed);
    expect(e.x).toBeCloseTo(0);
  });
  test("stops inside stopDist", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: TROOPER.stopDist - 1 }, true, [], [], 1);
    expect(e.state).toBe("engage");
    expect(e.z).toBe(0); // may step sideways, never closer
  });
  test("does not walk when the target is dead", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: 50 }, false, [], [], 1);
    expect(e.state).toBe("idle");
    expect(e.z).toBe(0);
  });
  test("turns toward the target no faster than turnRate", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0;
    think(NAV, e, { x: 50, z: 0 }, true, [], [], 0.05); // target is at yaw PI/2
    expect(e.yaw).toBeCloseTo(TROOPER.turnRate * 0.05);
  });
  test("wants a shot only in range and when the timer is up", () => {
    const e = enemyAt(0, 0);
    e.shootT = 0;
    expect(think(NAV, e, { x: 0, z: TROOPER.fireRange - 1 }, true, [], [], 0.01).wantsShot).toBe(true);
    e.shootT = 0;
    expect(think(NAV, e, { x: 0, z: TROOPER.fireRange + 5 }, true, [], [], 0.01).wantsShot).toBe(false);
    e.shootT = 5;
    expect(think(NAV, e, { x: 0, z: 5 }, true, [], [], 0.01).wantsShot).toBe(false);
    e.shootT = 0;
    expect(think(NAV, e, { x: 0, z: 5 }, false, [], [], 0.01).wantsShot).toBe(false);
  });
  test("without a turn he never wants a shot, but says he is ready for one", () => {
    const e = enemyAt(0, 0);
    e.shootT = e.turnT = 0;
    expect(think(NAV, e, { x: 0, z: 5 }, true, [], [], 0.01)).toMatchObject({ ready: true, wantsShot: false });
    const wall = rectFromCentre(0, 3, 40, 1);
    expect(think(NAV, e, { x: 0, z: 6 }, true, [], [wall], 0.01).ready).toBe(false);
  });
  test("timers count down", () => {
    const e = enemyAt(0, 0);
    e.shootT = 1;
    e.aimT = 1;
    think(NAV, e, { x: 0, z: 5 }, true, [], [], 0.25);
    expect(e.shootT).toBeCloseTo(0.75);
    expect(e.aimT).toBeCloseTo(0.75);
  });
  test("a building in the way keeps him outside it", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0;
    const wall = rectFromCentre(0, 1.5, 10, 2); // z 0.5..2.5 right in front
    for (let i = 0; i < 100; i++) think(NAV, e, { x: 0, z: 50 }, true, [], [wall], 0.05);
    expect(e.z).toBeLessThanOrEqual(0.5 - TROOPER.radius + 1e-6);
  });
  test("pushes away from a living neighbour, ignores a dead one", () => {
    const a = enemyAt(0, 0);
    a.yaw = 0;
    const b = enemyAt(0.1, 0.5);
    think(NAV, a, { x: 0, z: 50 }, true, [a, b], [], 0.1);
    const moved = { x: a.x, z: a.z };
    const a2 = enemyAt(0, 0);
    a2.yaw = 0;
    const dead = enemyAt(0.1, 0.5);
    dead.dead = true;
    think(NAV, a2, { x: 0, z: 50 }, true, [a2, dead], [], 0.1);
    expect(a2.x).toBeCloseTo(0); // untouched by the corpse
    expect(moved.x).toBeLessThan(0); // pushed to the other side of b (b is at +x)
  });

  test("keeps walking when he is close but cannot see the target", () => {
    const e = enemyAt(0, 0);
    const wall = rectFromCentre(0, 3, 40, 1); // between him and a target 6 m away
    think(NAV, e, { x: 0, z: 6 }, true, [], [wall], 0.1);
    expect(e.state).toBe("chase");
  });
  test("out of sight on another road he heads for the junction, not at the target", () => {
    const rects: Rect[] = LOTS.map(footprint); // the real buildings
    const e = enemyAt(-150, 5); // A1, target on A2 straight south, behind the building rows
    for (let i = 0; i < 90; i++) think(NAV, e, { x: -150, z: AV2_Z + 15 }, true, [], rects, 1 / 30);
    expect(e.x).toBeLessThan(-150 - 3); // went west along A1 toward the x = -220 connector
    expect(e.z).toBeLessThan(15); // and stayed on the avenue
  });
  test("makes no progress: stuck only after two checks in a row", () => {
    const e = enemyAt(0, 0);
    const wall = rectFromCentre(0, 1, 4000, 1); // right in front of him and endless: he cannot get anywhere
    const step = (s: number) => {
      for (let i = 0; i < s * 30; i++) think(NAV, e, { x: 0, z: 50 }, true, [], [wall], 1 / 30);
    };
    step(TROOPER.stuckTime * 0.9);
    expect(e.stuck).toBe(false);
    step(TROOPER.stuckTime * 0.5); // first check failed
    expect(e.stuck).toBe(false);
    step(TROOPER.stuckTime); // second one
    expect(e.stuck).toBe(true);
  });
  test("a walking enemy is never stuck", () => {
    const e = enemyAt(0, -100);
    for (let i = 0; i < 30 * 12; i++) think(NAV, e, { x: 0, z: 300 }, true, [], [], 1 / 30);
    expect(e.stuck).toBe(false);
  });
  test("different slots do not all repath on the same frame", () => {
    const t = [0, 1, 2, 3].map((slot) => new Enemy(TROOPER, slot).repathT);
    expect(new Set(t).size).toBe(4);
  });
});

describe("states", () => {
  const wall = rectFromCentre(0, 3, 40, 1); // between a shooter at z 0 and a target 6 m away
  test("chase while far, even with a clear line", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: TROOPER.stopDist + 5 }, true, [], [], 0.1);
    expect(e.state).toBe("chase");
  });
  test("chase becomes engage with a clear line inside stopDist", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: TROOPER.stopDist + 5 }, true, [], [], 0.1);
    expect(e.state).toBe("chase");
    think(NAV, e, { x: 0, z: TROOPER.stopDist - 1 }, true, [], [], 0.1);
    expect(e.state).toBe("engage");
  });
  test("engage falls back to chase when the line is lost", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: 6 }, true, [], [], 0.1);
    expect(e.state).toBe("engage");
    think(NAV, e, { x: 0, z: 6 }, true, [], [wall], 0.1);
    expect(e.state).toBe("chase");
  });
  test("engage falls back to chase when the target moves beyond stopDist", () => {
    const e = enemyAt(0, 0);
    think(NAV, e, { x: 0, z: 6 }, true, [], [], 0.1);
    think(NAV, e, { x: 0, z: TROOPER.stopDist + 1 }, true, [], [], 0.1);
    expect(e.state).toBe("chase");
    expect(e.strafeDir).toBe(0);
  });
  test("a dead target means idle from any state", () => {
    for (const z of [6, 50]) {
      const e = enemyAt(0, 0);
      think(NAV, e, { x: 0, z }, true, [], [], 0.1);
      think(NAV, e, { x: 0, z }, false, [], [], 0.1);
      expect(e.state).toBe("idle");
      expect(e.strafeDir).toBe(0);
      expect(e.clip()).toBe("idle");
    }
  });
});

describe("flank offset", () => {
  const slot1 = () => enemyAt(0, 0, TROOPER, 1); // flank > 0
  test("the goal is perpendicular to the approach, on the slot's side", () => {
    const e = slot1();
    think(NAV, e, { x: 0, z: 50 }, true, [], [], 1); // approaching along +z: the offset is along +x
    expect(e.x).toBeGreaterThan(0);
    expect(e.x / e.z).toBeCloseTo(e.flank / 50);
    const f = slot1();
    think(NAV, f, { x: 50, z: 0 }, true, [], [], 1); // approaching along +x: the offset is along -z
    expect(f.z).toBeLessThan(0);
    expect(f.z / f.x).toBeCloseTo(-f.flank / 50);
  });
  test("two slots walk to different sides", () => {
    const a = enemyAt(0, 0, TROOPER, 0);
    const b = enemyAt(0, 0, TROOPER, 1);
    think(NAV, a, { x: 0, z: 50 }, true, [], [], 1);
    think(NAV, b, { x: 0, z: 50 }, true, [], [], 1);
    expect(a.x).toBeLessThan(0);
    expect(b.x).toBeGreaterThan(0);
  });
  test("is dropped when the offset goal is not in sight", () => {
    const e = slot1();
    const wall = rectFromCentre(7, 50, 6, 20); // x 4..10 around z 50: the target is clear, the offset point is inside it
    const target = { x: 0, z: 50 };
    expect(hasLineOfSight(e, target, [wall], TROOPER.radius)).toBe(true);
    think(NAV, e, target, true, [], [wall], 1);
    expect(e.x).toBeCloseTo(0);
    expect(e.z).toBeCloseTo(TROOPER.walkSpeed);
  });
  test("does not apply while engaging, only while walking in the open", () => {
    const e = slot1();
    think(NAV, e, { x: 0, z: 6 }, true, [], [], 0.01);
    expect(e.x).toBe(0);
  });
});

describe("strafing", () => {
  // Fixed timing: a 1 s step after a 0.5 s pause. The rng only picks the side: below 0.5 is -1, else +1.
  const STEPS: EnemyType = { ...STRAIGHT, strafe: { speed: 1, time: [1, 1], pause: [0.5, 0.5] } };
  const target = { x: 0, z: 6 }; // inside stopDist, along +z
  const side = (r: number) => enemyAt(0, 0, STEPS, 0, () => r);
  const run = (e: Enemy, seconds: number, rects: Rect[] = []) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) think(NAV, e, target, true, [], rects, 1 / 30);
  };

  test("stands for the pause, then steps sideways, then stands again", () => {
    const e = side(0.9);
    run(e, 0.4);
    expect(e.strafeDir).toBe(0);
    expect(e.x).toBe(0);
    run(e, 0.3); // 0.7 s: the step has started
    expect(e.strafeDir).toBe(1);
    expect(e.strafing).toBe(true);
    expect(e.clip()).toBe("fireWalk");
    expect(e.x).toBeGreaterThan(0);
    run(e, 1); // 1.7 s: the 1 s step is over
    expect(e.strafeDir).toBe(0);
    const x = e.x;
    expect(x).toBeCloseTo(1, 0); // speed 1 m/s for 1 s
    expect(Math.hypot(target.x - e.x, target.z - e.z)).toBeCloseTo(6, 1); // steps are perpendicular to the line to the target, so he circles it: the distance stays
    run(e, 0.2);
    expect(e.x).toBe(x); // standing in the pause
  });
  test("the rng picks the side", () => {
    const left = side(0.1);
    const right = side(0.9);
    run(left, 1);
    run(right, 1);
    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeGreaterThan(0);
  });
  test("a step is perpendicular to the direction to the target, whatever it is", () => {
    const e = side(0.9);
    e.strafeT = 0; // start a step now
    const diag = { x: 4, z: 4 };
    think(NAV, e, diag, true, [], [], 1 / 30);
    expect(e.strafeDir).toBe(1);
    const along = (diag.x * e.x + diag.z * e.z) / Math.hypot(diag.x, diag.z); // movement along the line to the target
    expect(Math.hypot(e.x, e.z)).toBeCloseTo(1 / 30); // it did move, at strafe speed
    expect(along).toBeCloseTo(0);
  });
  test("a wall beside him stops the step early", () => {
    const e = side(0.9);
    const wall = rectFromCentre(5.5, 0, 10, 10); // x 0.5..10.5: only 0.1 m between his edge and it
    let started = -1;
    let ended = -1;
    for (let i = 0; i < 90; i++) {
      think(NAV, e, target, true, [], [wall], 1 / 30);
      if (started < 0 && e.strafeDir !== 0) started = i;
      if (started >= 0 && ended < 0 && e.strafeDir === 0) ended = i;
    }
    expect(started).toBeGreaterThanOrEqual(0);
    expect(ended - started).toBeLessThan(10); // far shorter than the 30 frames of a full step
    expect(e.x).toBeLessThanOrEqual(0.1 + 1e-6);
  });
  test("is not stuck while strafing in position, and still wants to shoot", () => {
    const e = side(0.9);
    e.shootT = 0;
    expect(think(NAV, e, target, true, [], [], 1 / 30).wantsShot).toBe(true);
    run(e, 10);
    expect(e.stuck).toBe(false);
    expect(e.stuckWarn).toBe(false);
    expect(e.stuckT).toBe(0);
  });
  test("a shot attempt works mid-step", () => {
    const e = side(0.9);
    run(e, 0.7);
    expect(e.strafing).toBe(true);
    e.shootT = 0;
    expect(think(NAV, e, target, true, [], [], 1 / 30).wantsShot).toBe(true);
  });
  test("a crowd that never moves still does not end up strafing through its neighbour", () => {
    const e = side(0.9);
    const b = enemyAt(1, 0, STEPS, 1, () => 0.9); // right where he would step
    run(e, 0.5);
    for (let i = 0; i < 60; i++) think(NAV, e, target, true, [e, b], [], 1 / 30);
    expect(Math.hypot(e.x - b.x, e.z - b.z)).toBeGreaterThan(TROOPER.separation - 0.1);
  });
});

describe("stuck detector config", () => {
  test("stuckProgress sets how little progress counts as stuck", () => {
    const blocked = rectFromCentre(0, 1, 4000, 1);
    const run = (type: EnemyType) => {
      const e = enemyAt(0, 0, type);
      for (let i = 0; i < 30 * type.stuckTime * 3; i++) think(NAV, e, { x: 0, z: 50 }, true, [], [blocked], 1 / 30);
      return e.stuck;
    };
    expect(run(STRAIGHT)).toBe(true);
    expect(run({ ...STRAIGHT, stuckProgress: 0 })).toBe(false); // nothing is too little
  });
});

describe("same road, target not in sight", () => {
  const rects: Rect[] = [...LOTS.map(footprint), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
  // The target stands in the service passage that fence (-44.2, -18.3) closes, behind it: nearest road is A1, but the
  // fence and the buildings around it block every straight line from the avenue.
  const target = { x: -44.2, z: -23 };
  test("the setup: same road, no line, no junctions to follow", () => {
    const e = enemyAt(60, 5, TROOPER);
    expect(hasLineOfSight(e, target, rects, TROOPER.radius)).toBe(false);
    expect(NAV.findPath(e, target)).toEqual([]);
  });
  test("he walks along the avenue to the point level with the target instead of into the buildings", () => {
    const e = enemyAt(60, 5, TROOPER);
    let minZ = Infinity;
    for (let i = 0; i < 30 * 75; i++) {
      think(NAV, e, target, true, [e], rects, 1 / 30);
      minZ = Math.min(minZ, e.z);
    }
    expect(minZ).toBeGreaterThan(-8); // never headed for the building line at z = -18
    expect(Math.abs(e.x - target.x)).toBeLessThan(1);
    expect(Math.abs(e.z)).toBeLessThan(1); // on the avenue's centre line
  });
  test("once there he waits, and the stuck check gives him up after two periods", () => {
    const e = enemyAt(-44, 0, TROOPER);
    const run = (s: number) => {
      for (let i = 0; i < s * 30; i++) think(NAV, e, target, true, [e], rects, 1 / 30);
    };
    run(TROOPER.stuckTime * 0.9);
    expect(e.stuck).toBe(false);
    run(TROOPER.stuckTime * 2.2);
    expect(e.stuck).toBe(true);
  });
});

describe("a post", () => {
  const target = { x: 0, z: 20 }; // farther than stopDist: without a post he would walk on
  const run = (e: Enemy, s: number, rects: Rect[] = [], at = target) => {
    for (let t = 0; t < s; t += 1 / 30) think(NAV, e, at, true, [], rects, 1 / 30);
  };
  test("he goes there, stays and shoots from it", () => {
    const e = enemyAt(0, 0);
    e.post = () => ({ x: 3, z: 0 });
    run(e, 5);
    expect(Math.hypot(e.x - 3, e.z)).toBeLessThan(0.4);
    expect([e.state, e.strafeDir]).toEqual(["engage", 0]);
    e.shootT = 0;
    expect(think(NAV, e, target, true, [], [], 0.01).wantsShot).toBe(true);
  });
  test("he leaves it for good when it no longer hides him", () => {
    const e = enemyAt(0, 0);
    let good = true;
    e.post = () => (good ? { x: 0, z: 0 } : null);
    run(e, 1);
    expect(e.z).toBeCloseTo(0);
    good = false;
    run(e, 1);
    good = true;
    run(e, 1);
    expect(e.post).toBeNull();
    expect(e.z).toBeGreaterThan(3);
  });
  test("he leaves it when the target is out of range, or out of sight for a while", () => {
    const e = enemyAt(0, 0);
    e.post = () => ({ x: 0, z: 0 });
    run(e, 1, [], { x: 0, z: TROOPER.fireRange + 5 });
    expect(e.post).toBeNull();
    const f = enemyAt(0, 0);
    f.post = () => ({ x: 0, z: 0 });
    const wall = [rectFromCentre(0, 10, 8, 1)];
    run(f, PATROL.hiddenTime - 0.5, wall);
    expect(f.post).not.toBeNull();
    run(f, 1, wall);
    expect(f.post).toBeNull();
  });
});
