import { describe, expect, test } from "bun:test";
import { GANGER, RIOT, SOLDIER } from "../config/enemies";
import { rectFromCentre, resolveCircle, roofUnder, type Rect } from "../core/collision";
import { mulberry32 } from "../core/math";
import { shapeOf } from "../maps/lot";
import { SUBURB } from "../maps/suburb";
import { STREET_Z } from "../maps/suburb/plan";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { hasLineOfSight } from "./nav";
import { createRoofs, hop } from "./roofs";
import type { EnemyType } from "./types";

const DT = 1 / 30;
const world = () => {
  const rects: Rect[] = [...SUBURB.fences.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)), ...SUBURB.houses.map((h) => ({ ...rectFromCentre(h.x, h.z, h.sx, h.sz), top: h.h })), ...SUBURB.lots.flatMap(shapeOf)];
  return { rects, nav: SUBURB.footNav!, roofs: createRoofs(rects, SUBURB.footNav!) };
};
// its main roofs: the plain blocks, and the first shape of every building with a model
const HOMES = [
  ...SUBURB.houses.map((h, i) => ({ x: h.x, z: h.z, sz: h.sz, h: h.h, rect: SUBURB.fences.length + i })),
  ...SUBURB.lots.flatMap((l, i) => {
    const r = shapeOf(l)[0];
    const rect = SUBURB.fences.length + SUBURB.houses.length + SUBURB.lots.slice(0, i).flatMap(shapeOf).length;
    return r.top === undefined ? [] : [{ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, sz: r.z1 - r.z0, h: r.top, rect }];
  }),
];
// z of the street in front of a house
const streetOf = (h: { z: number }) => (h.z < 0 ? -STREET_Z : STREET_Z);
// a house of the front rows
const onStreet = (h: { x: number; z: number; sz: number }) => Math.abs(h.x) < 100 && Math.abs(Math.abs(h.z - streetOf(h)) - h.sz / 2 - 10) < 0.1;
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
  const decks = SUBURB.lots.filter((l) => l.asset === "grocery").flatMap(shapeOf).filter((r) => r.top !== undefined && !r.ledge).map((r) => ({ x: r.x0 + 2, z: (r.z0 + r.z1) / 2, h: r.top! }));
  test("whoever has the super jump gets onto every single roof of the suburb", () => {
    const slow: string[] = [];
    [...HOMES.filter((q) => q.h !== decks[0].h), ...decks].forEach((h, i) => {
      const w = world();
      const target = { x: h.x, y: h.h + 1.7, z: h.z };
      const e = start(SOLDIER, Math.max(-125, Math.min(125, h.x + (i % 2 ? 30 : -30))), streetOf(h), i % 4);
      const t = play(w, e, target, 45, () => !e.air && e.feet > 0.5 && hasLineOfSight({ x: e.x, z: e.z, y: e.feet + 1.4 }, target, w.rects) && Math.hypot(e.x - h.x, e.z - h.z) <= SOLDIER.stopDist + 0.1);
      if (t === Infinity) slow.push(`${i} h ${h.h} at ${h.x.toFixed(0)},${h.z.toFixed(0)}: he is at ${e.x.toFixed(1)},${e.z.toFixed(1)} feet ${e.feet}`);
    });
    expect(slow).toEqual([]);
  }, 60000);
  test("he gets all the way to a target on the roof of a grocery, and down again", () => {
    expect(decks.length).toBe(1);
    for (const [i, d] of decks.entries()) {
      const w = world();
      const e = start(RIOT, Math.max(-125, Math.min(125, d.x + 30)), streetOf(d), i);
      const t = play(w, e, { x: d.x, y: d.h + 1.7, z: d.z }, 60, () => !e.air && Math.abs(e.feet - d.h) < 0.01, () => {
        // not through the wall of its roof either: he jumps over it
        expect(resolveCircle({ x: e.x, z: e.z }, 0.1, w.rects, e.feet + (e.air ? 0.1 : 0.6))).toBe(false);
      });
      expect(t).toBeLessThan(60);
      expect(play(w, e, { x: d.x + 25, y: 1.7, z: streetOf(d) }, 25, () => e.feet === 0, () => {
        expect(resolveCircle({ x: e.x, z: e.z }, 0.1, w.rects, e.feet + (e.air ? 0.1 : 0.6))).toBe(false);
      })).toBeLessThan(25);
    }
  }, 60000);
  test("on the way he is never inside a house", () => {
    const h = HOMES.find((q) => q.h > 9 && onStreet(q))!;
    const w = world();
    const e = start(SOLDIER, h.x - 40, streetOf(h));
    play(w, e, { x: h.x, y: h.h + 1.7, z: h.z }, 40, () => false, () => {
      if (!e.air) expect(resolveCircle({ x: e.x, z: e.z }, 0.3, w.rects, e.feet + 0.6)).toBe(false);
    });
  });
  test("a weak one stays on the street", () => {
    const h = HOMES.find((q) => q.h < 4 && onStreet(q))!;
    const w = world();
    const e = start(GANGER, h.x - 40, streetOf(h));
    let shots = 0;
    const target = { x: h.x, y: h.h + 1.7, z: h.z + Math.sign(streetOf(h) - h.z) * (h.sz / 2 - 1) };
    play(w, e, target, 30, () => false, () => {
      expect(e.feet).toBe(0);
      expect(e.stuck).toBe(false);
      if (e.state === "engage") shots++;
    });
    expect(shots).toBeGreaterThan(300); // most of the time he stands and shoots up at him
  });
  test("he comes down again when the target does", () => {
    const h = HOMES.find((q) => q.h > 5 && onStreet(q))!;
    const w = world();
    const e = start(RIOT, h.x, h.z);
    e.feet = h.h;
    expect(play(w, e, { x: h.x + 40, y: 1.7, z: streetOf(h) }, 25, () => e.feet === 0)).toBeLessThan(20);
    expect(roofUnder(e, 0.3, w.rects, 9)).toBe(0);
  });
  test("a house that came down opens and closes ways", () => {
    const w = world();
    const at = HOMES.find((q) => q.h > 6 && q.h < 7 && onStreet(q))!;
    w.roofs.watch({ x: at.x, y: 7.7, z: at.z }, DT);
    expect(w.roofs.step({ x: at.x, z: streetOf(at) }, 0, 0.4, 4)?.leap?.top).not.toBe(1.2);
    w.rects[at.rect].top = 1.2;
    w.roofs.watch({ x: at.x, y: 2.9, z: at.z }, DT);
    expect(w.roofs.step({ x: at.x, z: streetOf(at) }, 0, 0.4, 4)?.leap?.top).toBe(1.2);
  });
});

test("who waits below for a target he cannot see stands still", () => {
  const h = HOMES.find((q) => q.h > 6 && q.h < 7 && onStreet(q))!;
  const w = world();
  const e = start(GANGER, h.x - 30, streetOf(h));
  const target = { x: h.x, y: h.h + 1.7, z: h.z - Math.sign(streetOf(h) - h.z) * (h.sz / 2 - 1) }; // at the far edge
  play(w, e, target, 25, () => false);
  const at = { x: e.x, z: e.z };
  play(w, e, target, 5, () => false);
  expect(e.waiting).toBe(true);
  expect(e.clip()).toBe("idle");
  expect(e).toMatchObject(at);
  play(w, e, { ...target, y: 1.7, z: streetOf(h) }, 1, () => false);
  expect(e.waiting).toBe(false);
});
