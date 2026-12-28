import { describe, expect, test } from "bun:test";
import type { Rect } from "../../core/collision";
import {
  ASPHALT,
  AV2_Z,
  AV_HALF,
  CONNECTOR_ASPHALT,
  CONNECTOR_X,
  CROSS_HALF,
  CROSS_LEN,
  FENCE_T,
  FENCES,
  LOTS,
  SIDEWALKS,
  MEDIANS,
  BENDS,
  BUILD_LINE,
  JUNCTIONS,
  SIDE_X,
  bendPoint,
  onKerb,
  ringDistance,
  NAV,
} from "./plan";
import { footprint } from "../lot";

// Layout invariants: buildings never overlap each other, ids are unique, fences seal gaps without
// sitting inside a building.

type Box = Rect;

const overlap = (a: Box, b: Box, eps = 1e-6) => a.x0 < b.x1 - eps && a.x1 > b.x0 + eps && a.z0 < b.z1 - eps && a.z1 > b.z0 + eps;

describe("LOTS", () => {
  test("there are lots, with unique ids", () => {
    expect(LOTS.length).toBeGreaterThan(10);
    expect(new Set(LOTS.map((l) => l.id)).size).toBe(LOTS.length);
  });
  test("every lot has a positive size", () => {
    for (const l of LOTS) {
      expect(l.w).toBeGreaterThan(0);
      expect(l.d).toBeGreaterThan(0);
    }
  });
  test("no two lots overlap", () => {
    const clashes: string[] = [];
    for (let i = 0; i < LOTS.length; i++)
      for (let j = i + 1; j < LOTS.length; j++) if (overlap(footprint(LOTS[i]), footprint(LOTS[j]))) clashes.push(`${LOTS[i].id}/${LOTS[j].id}`);
    expect(clashes).toEqual([]);
  });
});

describe("FENCES", () => {
  test("have a positive size", () => {
    expect(FENCES.length).toBeGreaterThan(0);
    for (const f of FENCES) {
      expect(f.sx).toBeGreaterThan(0);
      expect(f.sz).toBeGreaterThan(0);
    }
  });
  // The cross-street fences are 0.6 m thick and run along the edge of the first avenue lot at each
  // corner (gap 0 there), so they share FENCE_T of that lot's footprint by design. More than that
  // would mean a fence is buried in a building.
  test("do not sit inside a building (beyond their own thickness)", () => {
    const clashes: string[] = [];
    FENCES.forEach((f, i) => {
      const fb = { x0: f.x - f.sx / 2, x1: f.x + f.sx / 2, z0: f.z - f.sz / 2, z1: f.z + f.sz / 2 };
      for (const l of LOTS) if (overlap(fb, footprint(l), FENCE_T + 0.01)) clashes.push(`fence${i}/${l.id}`);
    });
    expect(clashes).toEqual([]);
  });
  // What is drawn of a fence between two buildings: set back from the line, and joined to both.
  const blocks = FENCES.filter((f) => f.drawn.length === 1 && (f.drawn[0].x !== f.x || f.drawn[0].z !== f.z));
  test("most are drawn as blocks between two buildings, and reach into exactly those two", () => {
    expect(blocks.length).toBeGreaterThan(FENCES.length / 2);
    for (const f of blocks) expect(LOTS.filter((l) => overlap(fenceBox(f.drawn[0]), footprint(l), 0.01)).length).toBe(2);
  });
  test("no lone pillar: a fence shorter than 2.5 m is never drawn on the line, except at a street corner", () => {
    const lone = FENCES.filter((f) => Math.max(f.sx, f.sz) < 2.5 && f.drawn[0].x === f.x && f.drawn[0].z === f.z);
    // the other arm of the corner: a fence of the next street that touches this one
    for (const f of lone) expect(FENCES.some((o) => o !== f && overlap(fenceBox(f), fenceBox(o), -0.05))).toBe(true);
  });
  test("nothing drawn of a fence touches asphalt or a sidewalk", () => {
    const clashes: string[] = [];
    FENCES.forEach((f, i) => f.drawn.forEach((d) => ROADS.forEach((r, k) => { if (overlap(fenceBox(d), r)) clashes.push(`fence${i}/road${k}`); })));
    expect(clashes).toEqual([]);
  });
});

const fenceBox = (f: { x: number; z: number; sx: number; sz: number }): Rect => ({ x0: f.x - f.sx / 2, x1: f.x + f.sx / 2, z0: f.z - f.sz / 2, z1: f.z + f.sz / 2 });
const ROADS: Rect[] = [...ASPHALT, ...SIDEWALKS];

describe("roads", () => {
  test("no lot footprint touches asphalt or a sidewalk", () => {
    const clashes: string[] = [];
    for (const l of LOTS) ROADS.forEach((r, i) => { if (overlap(footprint(l), r)) clashes.push(`${l.id}/road${i}`); });
    expect(clashes).toEqual([]);
  });
  test("fences do not touch asphalt or a sidewalk", () => {
    const clashes: string[] = [];
    FENCES.forEach((f, i) => ROADS.forEach((r, k) => { if (overlap(fenceBox(f), r)) clashes.push(`fence${i}/road${k}`); }));
    expect(clashes).toEqual([]);
  });
  test("every connector runs from A1 to A2", () => {
    for (const x of CONNECTOR_X) {
      const r = CONNECTOR_ASPHALT.find((c) => c.x0 === x - CROSS_HALF && c.x1 === x + CROSS_HALF && c.z0 >= 0);
      expect(r).toBeDefined();
      expect(r!.z0).toBe(AV_HALF);
      expect(r!.z1).toBe(AV2_Z - AV_HALF);
    }
  });
  test("the x = 0 street also continues north as a dead end", () => {
    expect(CONNECTOR_ASPHALT.some((c) => c.x0 === -CROSS_HALF && c.z0 === -CROSS_LEN)).toBe(true);
  });
  test("sidewalk strips do not overlap each other", () => {
    const clashes: string[] = [];
    for (let i = 0; i < SIDEWALKS.length; i++) for (let j = i + 1; j < SIDEWALKS.length; j++) if (overlap(SIDEWALKS[i], SIDEWALKS[j])) clashes.push(`${i}/${j}`);
    expect(clashes).toEqual([]);
  });
});

describe("the ring", () => {
  test("ringDistance is 0 on the centre line, straight or bent", () => {
    for (const [x, z] of [[0, 0], [300, AV2_Z], [SIDE_X, 80], [-SIDE_X, 30]]) expect(ringDistance(x, z)).toBeCloseTo(0);
    for (const b of BENDS) for (const t of [0, 0.4, 0.8, 1.2, Math.PI / 2]) {
      const p = bendPoint(b, BUILD_LINE, t);
      expect(ringDistance(p.x, p.z)).toBeCloseTo(0);
    }
    expect(ringDistance(100, 9)).toBeCloseTo(9);
    expect(ringDistance(-SIDE_X - 7, 80)).toBeCloseTo(7);
  });
  test("a bend starts and ends on the straight centre lines", () => {
    for (const b of BENDS) {
      expect(bendPoint(b, BUILD_LINE, 0).z).toBeCloseTo(b.sz < 0 ? 0 : AV2_Z);
      expect(bendPoint(b, BUILD_LINE, Math.PI / 2).x).toBeCloseTo(b.sx * SIDE_X);
    }
  });
  test("onKerb follows the round kerbs of a bend", () => {
    for (const b of BENDS) for (const t of [0.05, 0.4, 0.8, 1.2, 1.5]) {
      const at = (r: number) => { const p = bendPoint(b, r, t); return onKerb(p.x, p.z); };
      expect([3, 9, 13, BUILD_LINE, 23, 28, 31].map(at)).toEqual([true, false, false, true, false, false, true]);
    }
    expect(onKerb(100, 0)).toBe(true); // median
    expect(onKerb(100, 6)).toBe(false);
    expect(onKerb(100, 15)).toBe(true); // sidewalk
    expect(onKerb(SIDE_X + 15, 80)).toBe(true);
    expect(onKerb(SIDE_X + 6, 80)).toBe(false);
  });
  test("medians stay clear of the junctions", () => {
    for (const j of JUNCTIONS) expect(MEDIANS.some((m) => j.x > m.x0 && j.x < m.x1 && j.z > m.z0 && j.z < m.z1)).toBe(false);
  });
});

describe("nearestRoad", () => {
  test("picks the avenue or connector under the point", () => {
    expect(NAV.nearestRoad(100, 3)).toMatchObject({ axis: "x", centre: 0, min: -440, max: 440 });
    expect(NAV.nearestRoad(-100, AV2_Z - 5)).toMatchObject({ axis: "x", centre: AV2_Z, min: -440, max: 440 });
    expect(NAV.nearestRoad(221, 80)).toMatchObject({ axis: "z", centre: 220, min: AV_HALF, max: AV2_Z - AV_HALF });
    expect(NAV.nearestRoad(-3, 60)).toMatchObject({ axis: "z", centre: 0, min: AV_HALF, max: AV2_Z - AV_HALF });
  });
  test("the side avenues are roads too", () => {
    expect(NAV.nearestRoad(SIDE_X + 3, 80)).toMatchObject({ axis: "z", centre: SIDE_X, min: AV_HALF, max: AV2_Z - AV_HALF });
  });
  test("the north stub reaches down to -CROSS_LEN", () => {
    expect(NAV.nearestRoad(2, -100)).toMatchObject({ axis: "z", centre: 0, min: -CROSS_LEN, max: -AV_HALF });
  });
  test("a point on a sidewalk resolves to the nearer road", () => {
    expect(NAV.nearestRoad(60, AV2_Z + 15).centre).toBe(AV2_Z);
  });
});

// Walkability: flood fill on a 0.5 m grid from the player's start. Obstacles (buildings, fences) are
// inflated by the player radius. The streets must be connected and nothing behind the building lines reachable.
describe("walkability", () => {
  const CELL = 0.5;
  const R = 0.4;
  const X0 = -520;
  const Z0 = -240;
  const NX = 2080;
  const NZ = 1000;
  const blocked = new Uint8Array(NX * NZ);
  const obstacles: Rect[] = [...LOTS.map(footprint), ...FENCES.map(fenceBox)];
  for (const o of obstacles) {
    const i0 = Math.max(0, Math.floor((o.x0 - R - X0) / CELL));
    const i1 = Math.min(NX - 1, Math.ceil((o.x1 + R - X0) / CELL));
    const k0 = Math.max(0, Math.floor((o.z0 - R - Z0) / CELL));
    const k1 = Math.min(NZ - 1, Math.ceil((o.z1 + R - Z0) / CELL));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = X0 + (i + 0.5) * CELL;
        const z = Z0 + (k + 0.5) * CELL;
        if (x > o.x0 - R && x < o.x1 + R && z > o.z0 - R && z < o.z1 + R) blocked[k * NX + i] = 1;
      }
  }
  const idx = (x: number, z: number) => Math.floor((z - Z0) / CELL) * NX + Math.floor((x - X0) / CELL);
  const seen = new Uint8Array(NX * NZ);
  const queue = new Int32Array(NX * NZ);
  let head = 0;
  let tail = 0;
  seen[idx(-30, 15)] = 1;
  queue[tail++] = idx(-30, 15);
  while (head < tail) {
    const c = queue[head++];
    const i = c % NX;
    const k = (c - i) / NX;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di;
      const nk = k + dk;
      if (ni < 0 || nk < 0 || ni >= NX || nk >= NZ) continue;
      const n = nk * NX + ni;
      if (!blocked[n] && !seen[n]) {
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
  }
  const reach = (x: number, z: number) => seen[idx(x, z)] === 1;
  const free = (x: number, z: number) => blocked[idx(x, z)] === 0;

  test("the start is walkable and A1 and A2 are connected", () => {
    expect(reach(-30, 15)).toBe(true);
    expect(reach(0, AV2_Z)).toBe(true);
    expect(reach(-300, AV2_Z + 15)).toBe(true);
    expect(reach(300, AV2_Z - 15)).toBe(true);
  });
  test("the side avenues join A1 and A2, on their own", () => {
    for (const x of [-SIDE_X, SIDE_X]) for (const z of [0, AV2_Z / 2, AV2_Z]) expect(reach(x, z)).toBe(true);
    // every step along the centre line of the ring is free, all the way around
    for (const x of [-SIDE_X, SIDE_X]) for (let z = 0; z <= AV2_Z; z += CELL) expect(reach(x, z)).toBe(true);
    for (const z of [0, AV2_Z]) for (let x = -SIDE_X; x <= SIDE_X; x += CELL) expect(reach(x, z)).toBe(true);
  });
  test("buildings and fences alone keep the player in: he never gets to the edge of the grid", () => {
    let atEdge = 0;
    for (let i = 0; i < NX; i++) atEdge += seen[i] + seen[(NZ - 1) * NX + i];
    for (let k = 0; k < NZ; k++) atEdge += seen[k * NX] + seen[k * NX + NX - 1];
    expect(atEdge).toBe(0);
  });
  test("the middle of every connector and the north stub is reachable", () => {
    for (const x of CONNECTOR_X) expect(reach(x, AV2_Z / 2)).toBe(true);
    expect(reach(0, -100)).toBe(true);
  });
  test("ground behind the building lines is sealed off", () => {
    const behind: [number, number][] = [
      [100, -100], // behind A1 north row
      [-300, -150],
      [100, 90], // between the rows, deep behind the building lines
      [-100, 90],
      [300, 90],
      [-300, 90],
      [0, 215], // behind A2 south row
      [-300, 235],
      [300, 235],
      [-500, 215], // outside the ring's corners and side avenues
      [500, -60],
      [500, 215],
    ];
    for (const [x, z] of behind) {
      expect(free(x, z)).toBe(true); // the point itself is open ground, not inside a building
      expect(reach(x, z)).toBe(false);
    }
  });
  test("every reachable cell is on a road or sidewalk", () => {
    const stray: string[] = [];
    for (let k = 0; k < NZ && stray.length < 5; k++)
      for (let i = 0; i < NX; i++) {
        if (!seen[k * NX + i]) continue;
        const x = X0 + (i + 0.5) * CELL;
        const z = Z0 + (k + 0.5) * CELL;
        if (!ROADS.some((r) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6)) stray.push(`${x},${z}`);
      }
    expect(stray).toEqual([]);
  });
});
