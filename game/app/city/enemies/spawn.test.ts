import { describe, expect, test } from "bun:test";
import { OFFICER } from "../config/enemies";
import { rectFromCentre, type Rect } from "../core/collision";
import { mulberry32 } from "../core/math";
import { AV2_Z, CONNECTOR_Z0, CONNECTOR_Z1, FENCES, LOTS, NAV, ROADS, SIDE_X } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { hasLineOfSight } from "./nav";
import { isSpawnAcceptable, spawnPoint } from "./spawn";

const S = OFFICER.spawn;
const rng = () => mulberry32(3);
const east = { x: 1, z: 0 };
const west = { x: -1, z: 0 };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

// What the game collides with and what blocks sight: building footprints and fences (as in nav.test.ts).
const RECTS: Rect[] = [
  ...LOTS.map(footprint),
  ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)),
];
const inside = (p: { x: number; z: number }, q: Rect) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1;

describe("spawnPoint: position", () => {
  test("on A1, out of view: behind the player (ahead is plain view), within the spread", () => {
    const p = spawnPoint(NAV, { x: 0, z: 0 }, east, 0, S, rng());
    expect(p.x).toBeLessThanOrEqual(-S.dist);
    expect(Math.abs(p.z)).toBeLessThanOrEqual(S.zSpread);
  });
  test("on A2 the spread is around A2's axis", () => {
    const p = spawnPoint(NAV, { x: 0, z: AV2_Z }, west, 0, S, rng());
    expect(p.x).toBeGreaterThanOrEqual(S.dist);
    expect(Math.abs(p.z - AV2_Z)).toBeLessThanOrEqual(S.zSpread);
  });
  test("on a connector the enemy stays on the street, off the end margins", () => {
    const p = spawnPoint(NAV, { x: 220, z: 80 }, { x: 0, z: 1 }, 0, S, rng());
    expect(Math.abs(p.x - 220)).toBeLessThanOrEqual(S.zSpread);
    expect(p.z).toBeGreaterThanOrEqual(CONNECTOR_Z0 + S.endMargin);
    expect(p.z).toBeLessThanOrEqual(CONNECTOR_Z1 - S.endMargin);
  });
  test("clamps at the avenue ends", () => {
    const p = spawnPoint(NAV, { x: SIDE_X - 20, z: 0 }, east, 3, S, rng());
    expect(p.x).toBeLessThanOrEqual(SIDE_X - S.endMargin);
    expect(p.x).toBeGreaterThan(0);
  });
  test("slots are spread along the road", () => {
    const a = spawnPoint(NAV, { x: 0, z: 0 }, east, 0, S, rng());
    const b = spawnPoint(NAV, { x: 0, z: 0 }, east, 2, S, rng());
    expect(Math.abs(b.x - a.x)).toBeGreaterThanOrEqual(2 * S.slotSpacing - S.jitter);
  });
  test("is deterministic with a seeded rng and varies with the seed", () => {
    const a = spawnPoint(NAV, { x: 0, z: 0 }, east, 1, S, mulberry32(7), RECTS);
    expect(spawnPoint(NAV, { x: 0, z: 0 }, east, 1, S, mulberry32(7), RECTS)).toEqual(a);
    expect(spawnPoint(NAV, { x: 0, z: 0 }, east, 1, S, mulberry32(8), RECTS)).not.toEqual(a);
  });
});

describe("spawnPoint: out of sight", () => {
  // a wall across A1 between the player and the point ahead
  const wall = rectFromCentre(30, 0, 2, 60);

  test("a point hidden by a wall is used even though it is in the view cone", () => {
    const p = spawnPoint(NAV, { x: 0, z: 0 }, east, 0, S, rng(), [wall]);
    expect(p.x).toBeGreaterThanOrEqual(S.dist); // ahead
  });
  test("the same point in the open is plain view, so the enemy comes from behind instead", () => {
    const p = spawnPoint(NAV, { x: 0, z: 0 }, east, 0, S, rng(), []);
    expect(p.x).toBeLessThanOrEqual(-S.dist);
  });
  test("outside the view cone is accepted without a wall: looking across the road, the point along it is out of view", () => {
    const p = spawnPoint(NAV, { x: 0, z: 0 }, { x: 0, z: 1 }, 0, S, rng()); // facing south, the road runs east-west
    expect(p.x).toBeGreaterThanOrEqual(S.dist); // the first candidate, at 90 degrees
  });
  test("the cone edge is hideAngle: 45 degrees is in view, 135 degrees is not", () => {
    const f = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
    const T = { x: 0, z: 0 };
    expect(isSpawnAcceptable(NAV, { x: 80, z: 0 }, T, f, S, [])).toBe(false);
    expect(isSpawnAcceptable(NAV, { x: -80, z: 0 }, T, f, S, [])).toBe(true);
    const p = spawnPoint(NAV, T, f, 0, S, rng());
    expect(p.x).toBeLessThan(0);
  });
  test("looking straight up (no horizontal facing): the open street counts as seen", () => {
    expect(isSpawnAcceptable(NAV, { x: -80, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, S, [])).toBe(false);
  });
  test("when every candidate is in plain view the farthest one is taken", () => {
    const blind = { ...S, hideAngle: Math.PI, roadSamples: 0 }; // nothing is outside the cone, and the other roads are not tried
    const T = { x: 0, z: 0 };
    let last = 0;
    for (let tries = 1; tries <= S.tries; tries++) {
      const p = spawnPoint(NAV, T, east, 0, { ...blind, tries }, mulberry32(11));
      const d = NAV.pathLength(T, p);
      expect(d).toBeGreaterThanOrEqual(last); // each extra candidate can only make the pick farther
      last = d;
    }
    const first = spawnPoint(NAV, T, east, 0, { ...blind, tries: 1 }, mulberry32(11));
    expect(dist(T, spawnPoint(NAV, T, east, 0, blind, mulberry32(11)))).toBeGreaterThan(dist(T, first));
  });
});

describe("spawnPoint: distance along the roads", () => {
  test("a point on the neighbouring avenue is far by road even though the straight line is short", () => {
    // A1 to A2 is 160 m in a straight line but 360 m by road (to a connector, along it, and back).
    const T = { x: -100, z: 0 };
    const p = { x: -100, z: AV2_Z };
    expect(dist(T, p)).toBe(160);
    expect(NAV.pathLength(T, p)).toBeCloseTo(360);
    const far = { ...S, dist: 200, maxPath: 400 }; // the straight line is under it, the road is over it
    expect(isSpawnAcceptable(NAV, p, T, { x: 0, z: -1 }, far, [])).toBe(true);
    expect(isSpawnAcceptable(NAV, { x: -100, z: 30 }, T, { x: 0, z: -1 }, far, [])).toBe(false);
  });
  test("a point 30 m along the same road is too close, 60 m is not", () => {
    const T = { x: 0, z: 0 };
    expect(isSpawnAcceptable(NAV, { x: -30, z: 0 }, T, east, S, [])).toBe(false);
    expect(isSpawnAcceptable(NAV, { x: -60, z: 0 }, T, east, S, [])).toBe(true);
  });
  test("a close candidate is never taken over a farther one", () => {
    // On the stub (z -130..-22 after the margins) the player at -60 facing north: ahead is 55+ m away but in
    // view; behind is cut off at the end margin, 38 m away. Nothing is acceptable, so the farther (ahead) wins.
    const T = { x: 0, z: -60 };
    const north = { x: 0, z: -1 };
    for (let seed = 0; seed < 20; seed++) {
      const p = spawnPoint(NAV, T, north, 0, S, mulberry32(seed), RECTS);
      expect(NAV.pathLength(T, p)).toBeGreaterThanOrEqual(S.dist - 1e-9);
    }
  });
});

// Where the player cannot see a point: no clear line, or outside the view cone.
const seen = (p: { x: number; z: number }, T: { x: number; z: number }, f: { x: number; z: number }) =>
  hasLineOfSight(T, p, RECTS) && (f.x * (p.x - T.x) + f.z * (p.z - T.z)) / (Math.hypot(f.x, f.z) * dist(p, T)) >= Math.cos(S.hideAngle);

describe("spawnPoint: getting ahead of a moving target", () => {
  test("he walks into them: ahead on his road, hidden or too far to notice", () => {
    for (let seed = 0; seed < 20; seed++) for (let lane = 0; lane < S.lanes; lane++) {
      const T = { x: -200, z: 0 };
      const p = spawnPoint(NAV, T, east, lane, S, mulberry32(seed), RECTS, true);
      expect(p.x).toBeGreaterThan(T.x + S.dist);
      if (hasLineOfSight(T, p, RECTS)) expect(p.x - T.x).toBeGreaterThanOrEqual(S.farView);
    }
  });
  test("near the end of the road there is no ahead, and the usual rules apply", () => {
    const T = { x: SIDE_X - 35, z: 0 };
    expect(spawnPoint(NAV, T, east, 0, S, mulberry32(1), RECTS, true).x).toBeLessThan(T.x);
  });
});

describe("spawnPoint: widening the search", () => {
  // Every spot on these players' own road is in plain view (they look down the only long side, and the
  // other side is cut off by the road end), so the point has to come from another road.
  const cases = [
    { name: "connector end, facing into the street", T: { x: 0, z: 24 }, f: { x: 0, z: 1 } },
    { name: "connector end, facing along the other connector", T: { x: -220, z: 140 }, f: { x: 0, z: -1 } },
    { name: "avenue end, facing the long side", T: { x: 405, z: 0 }, f: west },
    { name: "avenue end on A2, facing the long side", T: { x: -405, z: AV2_Z }, f: east },
    { name: "stub end, facing the junction", T: { x: 0, z: -130 }, f: { x: 0, z: 1 } },
  ];
  for (const c of cases) {
    test(c.name, () => {
      for (let slot = 0; slot < 3; slot++) {
        for (let seed = 0; seed < 10; seed++) {
          const p = spawnPoint(NAV, c.T, c.f, slot, S, mulberry32(seed), RECTS);
          expect(seen(p, c.T, c.f)).toBe(false);
          expect(isSpawnAcceptable(NAV, p, c.T, c.f, S, RECTS)).toBe(true);
          const own = NAV.nearestRoad(c.T.x, c.T.z);
          const there = NAV.nearestRoad(p.x, p.z);
          expect(there.axis === own.axis && there.centre === own.centre && there.min === own.min).toBe(false); // another road
          expect(RECTS.some((q) => inside(p, q))).toBe(false);
        }
      }
    });
  }
  test("a candidate on another road is on its asphalt", () => {
    for (const c of cases) {
      const p = spawnPoint(NAV, c.T, c.f, 1, S, mulberry32(2), RECTS);
      const r = ROADS.find((q) => q.axis === NAV.nearestRoad(p.x, p.z).axis && q.centre === NAV.nearestRoad(p.x, p.z).centre && q.min === NAV.nearestRoad(p.x, p.z).min)!;
      expect(Math.abs((r.axis === "x" ? p.z : p.x) - r.centre)).toBeLessThanOrEqual(S.zSpread);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(SIDE_X + S.zSpread);
    }
  });
  test("a point beyond the walking cap is never taken while a nearer one is acceptable", () => {
    for (const c of cases) expect(NAV.pathLength(c.T, spawnPoint(NAV, c.T, c.f, 0, S, mulberry32(4), RECTS))).toBeLessThanOrEqual(S.maxPath);
  });
  test("with the extra roads off, the same players are in plain view (the case being fixed)", () => {
    const own = { ...S, roadSamples: 0 };
    const visible = cases.filter((c) => seen(spawnPoint(NAV, c.T, c.f, 0, own, mulberry32(1), RECTS), c.T, c.f));
    expect(visible.length).toBeGreaterThanOrEqual(4);
  });
  test("sweep: almost never in plain view near the bends, on the side avenues, the connectors and the stub", () => {
    const spots: { x: number; z: number }[] = [];
    for (const x of [-415, -380, -350, 350, 380, 415]) spots.push({ x, z: 0 }, { x, z: AV2_Z });
    for (const x of [-220, 0, 220]) for (let z = 20; z <= 140; z += 12) spots.push({ x, z });
    for (const x of [-SIDE_X, SIDE_X]) for (let z = 0; z <= AV2_Z; z += 16) spots.push({ x, z });
    for (let z = -135; z <= -20; z += 12) spots.push({ x: 0, z });
    const dirs8 = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), z: Math.sin((i * Math.PI) / 4) }));
    let n = 0;
    let visible = 0;
    for (const T of spots) for (const f of dirs8) for (let slot = 0; slot < 3; slot++) {
      n++;
      if (seen(spawnPoint(NAV, T, f, slot, S, mulberry32(slot + 1), RECTS), T, f)) visible++;
    }
    expect(visible / n).toBeLessThan(0.05);
  });
});

describe("spawnPoint: real map", () => {
  const spots = [
    { x: 0, z: 0 }, { x: -300, z: 0 }, { x: 350, z: 0 }, { x: -90, z: AV2_Z }, { x: 300, z: AV2_Z },
    { x: 0, z: 80 }, { x: 220, z: 80 }, { x: -220, z: 60 }, { x: 0, z: -76 },
  ];
  const dirs = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), z: Math.sin((i * Math.PI) / 4) }));

  test("never inside a building or fence; hidden and far on the long roads", () => {
    for (const T of spots) {
      for (const f of dirs) {
        for (let slot = 0; slot < 3; slot++) {
          const p = spawnPoint(NAV, T, f, slot, S, mulberry32(slot + 5), RECTS);
          expect(RECTS.some((q) => inside(p, q))).toBe(false);
          if (T.z === 0 || T.z === AV2_Z) expect(isSpawnAcceptable(NAV, p, T, f, S, RECTS)).toBe(true); // avenues: there is always room
        }
      }
    }
  });
});
