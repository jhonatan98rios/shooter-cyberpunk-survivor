import { describe, expect, test } from "bun:test";
import { rectFromCentre, resolveCircle, type Rect } from "../../core/collision";
import { PLAYER } from "../../config/player";
import { hasLineOfSight } from "../../enemies/nav";
import { footprint, shapeOf } from "../lot";
import { BLOCK_X, EAST, EDGE_Z, END_X, FENCES, FOOT_NAV, FRONT_X, HOUSE_LINE, HOUSES, HOUSING_BLOCK, LANE_HALF, LANES, LOTS, MANSION, NAV, onKerb, RING, SIDES, START, STREET_Z, WEST } from "./plan";

const ALL = [...HOUSES, ...MANSION].map((h): Rect => ({ ...rectFromCentre(h.x, h.z, h.sx, h.sz), top: h.h }));
const SHAPES = LOTS.map(shapeOf);
const SOLIDS = [...ALL, ...SHAPES.flat(), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
const ROOFS = SOLIDS.filter((r) => r.top !== undefined && !r.ledge);

// m between two of them, 0 when they touch
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

describe("the suburb", () => {
  test("houses are 4 to 6 m high and shops up to 8, inside the walls", () => {
    expect(new Set(HOUSES.map((h) => h.h))).toEqual(new Set([4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8]));
    for (const h of HOUSES) expect(h.sx > 7 && h.sx < 20).toBe(true);
    for (const r of [...ALL, ...SHAPES.flat()]) {
      expect(r.x0).toBeGreaterThan(WEST + 1);
      expect(r.x1).toBeLessThan(EAST - 1);
      expect(Math.max(Math.abs(r.z0), Math.abs(r.z1))).toBeLessThan(EDGE_Z - 1);
    }
  });
  test("nothing stands on the streets, their sidewalks or the lanes", () => {
    const free: Rect[] = [
      ...SIDES.map((s) => rectFromCentre(0, s * STREET_Z, 2 * FRONT_X, 2 * HOUSE_LINE)),
      ...SIDES.map((s) => rectFromCentre(s * END_X, 0, 2 * HOUSE_LINE, 2 * STREET_Z)),
      ...LANES.map((x) => rectFromCentre(x, 0, 2 * LANE_HALF, 2 * STREET_Z)),
    ];
    for (const f of free) for (const r of [...ALL, ...LOTS.map(footprint)]) expect(Math.min(f.x1, r.x1) - Math.max(f.x0, r.x0) > 1e-6 && Math.min(f.z1, r.z1) - Math.max(f.z0, r.z0) > 1e-6).toBe(false);
  });
  test("there is room to walk between any two buildings", () => {
    const own = [...ALL.slice(0, HOUSES.length).map((r) => [r]), ALL.slice(HOUSES.length), ...SHAPES]; // the wings of the big house touch it
    const tight = own.flatMap((a, i) => own.slice(i + 1).flatMap((b) => a.flatMap((p) => b.flatMap((q) => (gap(p, q) > 2 * PLAYER.radius ? [] : [[p, q]])))));
    expect(tight).toEqual([]);
  });
  test("both streets look at the housing block in the east and at houses in the west", () => {
    for (const s of SIDES) {
      const facing = (r: Rect) => r.z0 <= s * STREET_Z - 1 && r.z1 >= s * STREET_Z + 1;
      expect(facing(footprint(LOTS[HOUSING_BLOCK]))).toBe(true);
      expect(ALL.some((r) => r.x1 < -END_X && facing(r))).toBe(true);
    }
  });
  test("cars can drive all the way around, and the lanes join the two streets", () => {
    expect(NAV.findPath({ x: 0, z: -STREET_Z }, { x: 0, z: STREET_Z }).length).toBe(2);
    for (const x of LANES) expect(hasLineOfSight({ x, z: -STREET_Z }, { x, z: STREET_Z }, SOLIDS, 1.5)).toBe(true);
    expect(FOOT_NAV.pathLength({ x: LANES[1], z: -STREET_Z }, { x: LANES[1], z: STREET_Z })).toBeLessThan(2 * STREET_Z + 1);
  });
  test("every roof can be reached with the super jump, from the street or over other roofs", () => {
    const J = PLAYER.jump.height;
    const reached = new Set(ROOFS.filter((r) => r.top! <= J));
    for (const at of reached) for (const r of ROOFS) if (gap(at, r) <= 5 && r.top! - at.top! <= J) reached.add(r); // a set also visits what is added on the way
    expect(ROOFS.filter((r) => !reached.has(r))).toEqual([]);
  });
  test("on foot there is a free way along every road and alley, and all of them are connected", () => {
    const blocked = FOOT_NAV.roads.flatMap((r) => r.nodes.slice(1).flatMap((b, i) => (hasLineOfSight(r.nodes[i], b, SOLIDS, 0.45) ? [] : [[r.nodes[i], b]])));
    expect(blocked).toEqual([]);
    for (const n of FOOT_NAV.nodes) expect(FOOT_NAV.pathLength(FOOT_NAV.nodes[0], n)).toBeLessThan(Infinity);
    for (const r of FOOT_NAV.roads) expect(r.nodes.length).toBeGreaterThan(0);
  });
  test("the sidewalks are as high as a kerb, the asphalt is not", () => {
    for (const s of SIDES) {
      expect(onKerb(0, s * STREET_Z)).toBe(false);
      expect(onKerb(s * END_X, 0)).toBe(false);
      expect(onKerb(s * END_X, s * STREET_Z)).toBe(false);
      expect(onKerb(0, s * (RING.outer.z + 1))).toBe(true);
      expect(onKerb(0, s * (RING.inner.z - 1))).toBe(true);
      expect(onKerb(s * (BLOCK_X + 1), 0)).toBe(true);
    }
  });
  test("he starts in the open", () => {
    expect(resolveCircle({ x: START.x, z: START.z }, PLAYER.radius, SOLIDS)).toBe(false);
  });
});

describe("the walls of a building with a model", () => {
  test("lie inside its footprint, and turn with it", () => {
    for (const side of ["N", "S", "E", "W"] as const) {
      for (const lot of [LOTS[0], LOTS[HOUSING_BLOCK]]) {
        const l = { ...lot, side, c: 3, line: 50 };
        const f = footprint(l);
        for (const r of shapeOf(l)) expect(r.x0 >= f.x0 - 0.1 && r.x1 <= f.x1 + 0.1 && r.z0 >= f.z0 - 0.1 && r.z1 <= f.z1 + 0.1 && r.x1 > r.x0 && r.z1 > r.z0).toBe(true);
      }
    }
  });
  test("the yard of the housing block is open to the street", () => {
    expect(resolveCircle({ x: FRONT_X + 5, z: 0 }, 1, SOLIDS)).toBe(false);
    expect(hasLineOfSight({ x: END_X, z: 0 }, { x: FRONT_X + 8, z: 0 }, SOLIDS, 0.5)).toBe(true);
  });
});
