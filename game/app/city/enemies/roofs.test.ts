import { describe, expect, test } from "bun:test";
import { GANGER, RIOT, SOLDIER } from "../config/enemies";
import { rectFromCentre, resolveCircle, roofUnder, type Rect } from "../core/collision";
import { mulberry32 } from "../core/math";
import { SUBURB } from "../maps/suburb";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { hasLineOfSight } from "./nav";
import { createRoofs, hop } from "./roofs";
import type { EnemyType } from "./types";

const DT = 1 / 30;
const world = () => {
  const rects: Rect[] = [...SUBURB.fences.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)), ...SUBURB.houses.map((h) => ({ ...rectFromCentre(h.x, h.z, h.sx, h.sz), top: h.h }))];
  return { rects, nav: SUBURB.footNav!, roofs: createRoofs(rects, SUBURB.footNav!) };
};
const start = (type: EnemyType, x: number, z: number, slot = 0) => {
  const e = new Enemy(type, slot, mulberry32(slot + 5));
  e.place({ x, z }, { x: 0, z: 0 });
  return e;
};
// Plays until done() or `time` s are over; returns the seconds it took.
const play = (w: ReturnType<typeof world>, e: Enemy, target: { x: number; y: number; z: number }, time: number, done: () => boolean, each?: () => void) => {
  for (let t = 0; t < time; t += DT) {
    w.roofs.watch(target, DT);
    e.fly(DT, w.rects);
    think(w.nav, e, target, true, [e], w.rects, DT, w.roofs);
    each?.();
    if (done()) return t;
  }
  return Infinity;
};

describe("sight and roofs", () => {
  const house: Rect = { x0: 5, x1: 15, z0: -5, z1: 5, top: 4 };
  test("a house hides somebody on the other side of it, not somebody on it", () => {
    expect(hasLineOfSight({ x: 0, z: 0, y: 1.4 }, { x: 20, z: 0, y: 1.7 }, [house])).toBe(false);
    expect(hasLineOfSight({ x: 0, z: 0, y: 1.4 }, { x: 6, z: 0, y: 5.7 }, [house])).toBe(true);
    expect(hasLineOfSight({ x: 0, z: 0, y: 1.4 }, { x: 14, z: 0, y: 5.7 }, [house])).toBe(false); // the edge is in the way
    expect(hasLineOfSight({ x: 14, z: 0, y: 5.7 }, { x: 30, z: 0, y: 1.7 }, [house])).toBe(true);
  });
  test("without heights, and for what has no roof, it is a wall", () => {
    expect(hasLineOfSight({ x: 0, z: 0 }, { x: 6, z: 0 }, [house])).toBe(false);
    expect(hasLineOfSight({ x: 0, z: 0, y: 90 }, { x: 20, z: 0, y: 90 }, [{ ...house, top: undefined }])).toBe(false);
  });
});

describe("a jump", () => {
  test("goes straight across where two roofs face each other", () => {
    const { from, to } = hop({ x0: 0, x1: 10, z0: 0, z1: 10 }, { x0: 13, x1: 20, z0: 2, z1: 12 }, { x: 1, z: 5 });
    expect(from.z).toBe(5);
    expect(to.z).toBe(5);
    expect(from.x).toBeLessThan(10);
    expect(to.x).toBeGreaterThan(13);
  });
  test("never cuts through the wall it lands on", () => {
    for (const [feet, top, wide] of [[0, 4, 2.2], [4, 8, 5], [8, 4, 5], [4, 4.5, 1.5], [6, 6, 5]]) {
      const e = start(RIOT, -wide, 0);
      e.feet = feet;
      const wall: Rect = { x0: feet ? wide - wide : 0, x1: 20, z0: -5, z1: 5, top };
      e.leap({ to: { x: 0.9, z: 0 }, top });
      while (e.air) {
        e.fly(1 / 60, [wall]);
        if (e.x > wall.x0 - RIOT.radius * 0.5) expect(e.feet).toBeGreaterThan(top - 0.05);
      }
      expect(e.feet).toBe(top);
      expect(e.x).toBeCloseTo(0.9);
    }
  });
  test("a kill in the middle of it drops him to the ground", () => {
    const e = start(RIOT, 0, 0);
    e.leap({ to: { x: 6, z: 0 }, top: 4 });
    for (let i = 0; i < 12; i++) e.fly(DT, []);
    expect(e.feet).toBeGreaterThan(2);
    e.takeDamage(1e6, "body");
    for (let i = 0; i < 90; i++) e.fly(DT, []);
    expect(e.feet).toBe(0);
    expect(e.push.active).toBe(true);
  });
});

describe("after a target on a roof", () => {
  test("whoever has the super jump gets onto every single roof of the suburb", () => {
    const slow: string[] = [];
    SUBURB.houses.forEach((h, i) => {
      const w = world();
      const target = { x: h.x, y: h.h + 1.7, z: h.z };
      const e = start(SOLDIER, Math.max(-140, Math.min(140, h.x + (i % 2 ? 30 : -30))), 0, i % 4);
      const t = play(w, e, target, 45, () => !e.air && e.feet > 0.5 && hasLineOfSight({ x: e.x, z: e.z, y: e.feet + 1.4 }, target, w.rects) && Math.hypot(e.x - h.x, e.z - h.z) <= SOLDIER.stopDist + 0.1);
      if (t === Infinity) slow.push(`${i} h ${h.h} at ${h.x.toFixed(0)},${h.z.toFixed(0)}: he is at ${e.x.toFixed(1)},${e.z.toFixed(1)} feet ${e.feet}`);
    });
    expect(slow).toEqual([]);
  }, 60000);
  test("on the way he is never inside a house", () => {
    const h = SUBURB.houses.find((q) => q.h > 7 && Math.abs(q.z) < 20)!;
    const w = world();
    const e = start(SOLDIER, h.x - 40, 0);
    play(w, e, { x: h.x, y: h.h + 1.7, z: h.z }, 40, () => false, () => {
      if (!e.air) expect(resolveCircle({ x: e.x, z: e.z }, 0.3, w.rects, e.feet + 0.6)).toBe(false);
    });
  });
  test("a weak one stays on the street", () => {
    const h = SUBURB.houses.find((q) => q.h === 4 && Math.abs(q.z) < 20 && Math.abs(q.x) < 100)!;
    const w = world();
    const e = start(GANGER, h.x - 40, 0);
    let shots = 0;
    const target = { x: h.x, y: h.h + 1.7, z: h.z - Math.sign(h.z) * (h.sz / 2 - 1) };
    play(w, e, target, 30, () => false, () => {
      expect(e.feet).toBe(0);
      expect(e.stuck).toBe(false);
      if (e.state === "engage") shots++;
    });
    expect(shots).toBeGreaterThan(300); // most of the time he stands and shoots up at him
  });
  test("he comes down again when the target does", () => {
    const h = SUBURB.houses.find((q) => q.h > 5 && Math.abs(q.z) < 20 && Math.abs(q.x) < 100)!;
    const w = world();
    const e = start(RIOT, h.x, h.z);
    e.feet = h.h;
    expect(play(w, e, { x: h.x + 40, y: 1.7, z: 0 }, 25, () => e.feet === 0)).toBeLessThan(20);
    expect(roofUnder(e, 0.3, w.rects, 9)).toBe(0);
  });
  test("a house that came down opens and closes ways", () => {
    const w = world();
    const h = SUBURB.houses.findIndex((q) => q.h === 6);
    const at = SUBURB.houses[h];
    w.roofs.watch({ x: at.x, y: 7.7, z: at.z }, DT);
    expect(w.roofs.step({ x: at.x, z: 0 }, 0, 0.4, 4)?.leap?.top).not.toBe(1.2);
    w.rects[SUBURB.fences.length + h].top = 1.2;
    w.roofs.watch({ x: at.x, y: 2.9, z: at.z }, DT);
    expect(w.roofs.step({ x: at.x, z: 0 }, 0, 0.4, 4)?.leap?.top).toBe(1.2);
  });
});

test("who waits below for a target he cannot see stands still", () => {
  const h = SUBURB.houses.find((q) => q.h === 6 && Math.abs(q.z) < 20 && Math.abs(q.x) < 100)!;
  const w = world();
  const e = start(GANGER, h.x - 30, 0);
  const target = { x: h.x, y: h.h + 1.7, z: h.z + Math.sign(h.z) * (h.sz / 2 - 1) }; // at the far edge
  play(w, e, target, 25, () => false);
  const at = { x: e.x, z: e.z };
  play(w, e, target, 5, () => false);
  expect(e.waiting).toBe(true);
  expect(e.clip()).toBe("idle");
  expect(e).toMatchObject(at);
  play(w, e, { ...target, y: 1.7, z: 0 }, 1, () => false);
  expect(e.waiting).toBe(false);
});
