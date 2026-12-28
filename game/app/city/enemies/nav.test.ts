import { describe, expect, test } from "bun:test";
import { OFFICER } from "../config/enemies";
import { rectFromCentre, type Rect } from "../core/collision";
import { mulberry32 } from "../core/math";
import { ASPHALT, AV2_Z, FENCES, LOTS, NAV, SIDE_X } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { hasLineOfSight } from "./nav";

const { nodes: NAV_NODES, edges: NAV_EDGES, findPath, pathLength, roadPoint } = NAV;

// What the game collides with: building footprints and fences (game.ts adds the same two).
const worldRects = (): Rect[] => [
  ...LOTS.map(footprint),
  ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)),
];
const RECTS = worldRects();
const R = OFFICER.radius;
const inside = (p: { x: number; z: number }, q: Rect, m = 0) => p.x > q.x0 - m && p.x < q.x1 + m && p.z > q.z0 - m && p.z < q.z1 + m;
const nodeIndex = (x: number, z: number) => NAV_NODES.findIndex((n) => n.x === x && n.z === z);

describe("road graph", () => {
  test("measure gives the same lengths as pathLength", () => {
    const rng = mulberry32(12);
    const pick = () => ({ x: (rng() - 0.5) * 2 * SIDE_X, z: rng() * AV2_Z });
    for (let i = 0; i < 60; i++) {
      const from = pick();
      const to = NAV.measure(from);
      for (let k = 0; k < 20; k++) {
        const p = pick();
        expect(to(p)).toBeCloseTo(pathLength(from, p), 6);
      }
    }
  });
  test("has a node at every junction, every bend and the stub end", () => {
    expect(NAV_NODES.length).toBe(11); // (3 connectors + 2 side avenues) x 2 avenues + the north stub end
    expect(nodeIndex(0, 0)).toBeGreaterThanOrEqual(0);
    expect(nodeIndex(220, AV2_Z)).toBeGreaterThanOrEqual(0);
    for (const x of [-SIDE_X, SIDE_X]) for (const z of [0, AV2_Z]) expect(nodeIndex(x, z)).toBeGreaterThanOrEqual(0);
    expect(NAV_NODES.some((n) => n.x === 0 && n.z < -100)).toBe(true);
  });
  test("is connected: every node reaches every node", () => {
    for (let s = 0; s < NAV_NODES.length; s++) {
      const seen = new Set([s]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const [a, b] of NAV_EDGES) {
          if (seen.has(a) !== seen.has(b)) {
            seen.add(a).add(b);
            grew = true;
          }
        }
      }
      expect(seen.size).toBe(NAV_NODES.length);
    }
  });
  test("an edge runs straight between two nodes and is as long as it says", () => {
    for (const [a, b, len] of NAV_EDGES) {
      const A = NAV_NODES[a];
      const B = NAV_NODES[b];
      expect(A.x === B.x || A.z === B.z).toBe(true);
      expect(len).toBeCloseTo(Math.hypot(A.x - B.x, A.z - B.z));
    }
  });
  test("no edge is blocked by a building (the roads are open)", () => {
    for (const [a, b] of NAV_EDGES) expect(hasLineOfSight(NAV_NODES[a], NAV_NODES[b], RECTS, R)).toBe(true);
  });
});

describe("hasLineOfSight", () => {
  const box = rectFromCentre(0, 10, 4, 4); // x -2..2, z 8..12
  test("clear when nothing is in the way", () => {
    expect(hasLineOfSight({ x: 0, z: 0 }, { x: 0, z: 5 }, [box])).toBe(true);
    expect(hasLineOfSight({ x: 5, z: 0 }, { x: 5, z: 20 }, [box])).toBe(true);
    expect(hasLineOfSight({ x: 0, z: 0 }, { x: 0, z: 5 }, [])).toBe(true);
  });
  test("blocked by a building in the way", () => {
    expect(hasLineOfSight({ x: 0, z: 0 }, { x: 0, z: 20 }, [box])).toBe(false);
    expect(hasLineOfSight({ x: -6, z: 0 }, { x: 6, z: 20 }, [box])).toBe(false); // diagonal through it
    expect(hasLineOfSight({ x: 0, z: 20 }, { x: 0, z: 0 }, [box])).toBe(false); // either direction
  });
  test("stops at the target: a building behind it does not matter", () => {
    expect(hasLineOfSight({ x: 0, z: 0 }, { x: 0, z: 7 }, [box])).toBe(true);
  });
  test("blocked by a fence", () => {
    const f = FENCES[0];
    const fence = rectFromCentre(f.x, f.z, f.sx, f.sz);
    const wide = f.sx > f.sz; // fence runs along x
    const a = wide ? { x: f.x, z: f.z - 3 } : { x: f.x - 3, z: f.z };
    const b = wide ? { x: f.x, z: f.z + 3 } : { x: f.x + 3, z: f.z };
    expect(hasLineOfSight(a, b, [fence])).toBe(false);
  });
  test("radius makes a near miss count", () => {
    const a = { x: 2.2, z: 0 }; // passes 0.2 m beside the box
    const b = { x: 2.2, z: 20 };
    expect(hasLineOfSight(a, b, [box], 0)).toBe(true);
    expect(hasLineOfSight(a, b, [box], 0.1)).toBe(true);
    expect(hasLineOfSight(a, b, [box], R)).toBe(false); // a 0.4 m body does not fit
    expect(hasLineOfSight({ x: 2.5, z: 0 }, { x: 2.5, z: 20 }, [box], R)).toBe(true);
  });
  test("a line along a wall at exactly the radius is not blocked", () => {
    expect(hasLineOfSight({ x: 2 + R, z: 0 }, { x: 2 + R, z: 20 }, [box], R)).toBe(true);
  });
});

describe("findPath", () => {
  test("A1 to A2 goes through the nearest connector junction", () => {
    const west = findPath({ x: -200, z: 5 }, { x: -200, z: AV2_Z + 5 });
    expect(west.map((p) => [p.x, p.z])).toEqual([[-220, 0], [-220, AV2_Z]]);
    const east = findPath({ x: 250, z: -5 }, { x: 240, z: AV2_Z - 5 });
    expect(east.map((p) => [p.x, p.z])).toEqual([[220, 0], [220, AV2_Z]]);
    const mid = findPath({ x: 30, z: 5 }, { x: 40, z: AV2_Z + 5 });
    expect(mid.map((p) => [p.x, p.z])).toEqual([[0, 0], [0, AV2_Z]]);
  });
  test("same road: nothing to follow", () => {
    expect(findPath({ x: -300, z: 5 }, { x: 300, z: -5 })).toEqual([]); // both on A1
    expect(findPath({ x: 220, z: 30 }, { x: 222, z: 120 })).toEqual([]); // both on one connector
    expect(findPath({ x: 0, z: -40 }, { x: 3, z: -120 })).toEqual([]); // both on the stub
  });
  test("a connector to an avenue enters through the junction at its end", () => {
    const p = findPath({ x: 220, z: 80 }, { x: -30, z: 175 }); // connector, then A2
    expect(p.map((q) => [q.x, q.z])).toEqual([[220, AV2_Z], [0, AV2_Z]]); // (0, 160) is the junction next to the target along A2
    const q = findPath({ x: 0, z: -60 }, { x: 100, z: 5 }); // stub, then A1
    expect(q.map((r) => [r.x, r.z])).toEqual([[0, 0]]);
  });
  test("stub to an A2 target goes through A1's junction, a connector, then A2", () => {
    const p = findPath({ x: 0, z: -60 }, { x: 250, z: AV2_Z + 5 });
    expect(p[0]).toEqual({ x: 0, z: 0 });
    expect(p[p.length - 1].z).toBe(AV2_Z);
    expect(p.length).toBeGreaterThanOrEqual(2);
  });
  test("from one avenue's end to the other's: around the side avenue", () => {
    const p = findPath({ x: 400, z: 5 }, { x: 400, z: AV2_Z - 5 });
    expect(p.map((q) => [q.x, q.z])).toEqual([[SIDE_X, 0], [SIDE_X, AV2_Z]]);
    expect(findPath({ x: -SIDE_X, z: 40 }, { x: -SIDE_X, z: 120 })).toEqual([]); // both on one side avenue
  });
  test("a point inside a junction still gets a route", () => {
    const p = findPath({ x: 2, z: 2 }, { x: 0, z: 100 }); // centre of the A1 / x = 0 crossing, to the connector
    expect(p.length).toBeLessThanOrEqual(1);
    const q = findPath({ x: 1, z: AV2_Z - 3 }, { x: -150, z: 5 }); // A2 junction at x = 0 (A2 wins ties), to A1
    expect(q.map((r) => [r.x, r.z])).toEqual([[0, AV2_Z], [0, 0]]);
  });
});

describe("roadPoint", () => {
  test("is the point on the road's centre line level with the target", () => {
    expect(roadPoint({ x: -44.2, z: -23 })).toEqual({ x: -44.2, z: 0 }); // behind A1's north building line
    expect(roadPoint({ x: 100, z: AV2_Z + 9 })).toEqual({ x: 100, z: AV2_Z });
    expect(roadPoint({ x: 224, z: 80 })).toEqual({ x: 220, z: 80 }); // connector
    expect(roadPoint({ x: 3, z: -60 })).toEqual({ x: 0, z: -60 }); // stub
  });
  test("stays within the road's length", () => {
    expect(roadPoint({ x: 600, z: 3 }).x).toBeLessThanOrEqual(440);
  });
});

// ---- The main test: everybody gets to the target ------------------------------------------------
// Real map, real `think`, real `Enemy`. Enemies start all over both avenues, the connectors and the stub, a
// target stands on another street, and they all have to get within shooting position.
function startPoints() {
  const pts: { x: number; z: number; where: string }[] = [];
  for (let x = -400; x <= 400; x += 40) {
    for (const [z, where] of [[-7, "A1"], [7, "A1"], [AV2_Z - 7, "A2"], [AV2_Z + 7, "A2"]] as const) pts.push({ x, z, where });
  }
  for (const cx of [-220, 0, 220]) {
    for (let z = 30; z <= 140; z += 22) pts.push({ x: cx + (z % 2 ? 4 : -4), z, where: `connector ${cx}` });
  }
  for (const sx of [-SIDE_X, SIDE_X]) {
    for (let z = 0; z <= AV2_Z; z += 20) pts.push({ x: sx + (z % 40 ? 7 : -7), z, where: `side ${sx}` });
  }
  for (let z = -130; z <= -30; z += 20) pts.push({ x: z % 40 ? 3 : -3, z, where: "stub" });
  // keep only points that are on asphalt and clear of every building, fence and wall
  return pts.filter((p) => ASPHALT.some((a) => inside(p, a)) && !RECTS.some((q) => inside(p, q, R)));
}

const TARGETS = [
  { name: "A2 (-30,175)", x: -30, z: 175 },
  { name: "connector (220,80)", x: 220, z: 80 },
  { name: "stub (0,-60)", x: 0, z: -60 },
  { name: "side avenue (445,90)", x: 445, z: 90 },
  { name: "A1 (-30,15)", x: -30, z: 15 },
];
const DT = 1 / 30;
// The farthest start is ~590 m of road from the farthest target; at 1.7 m/s that is 347 s, so 240 s cannot work for them.
const MAX_TIME = 420;

describe("everybody reaches the target", () => {
  const starts = startPoints();
  test("the start set is big and on every kind of street", () => {
    expect(starts.length).toBeGreaterThanOrEqual(40);
    const kinds = new Set(starts.map((s) => s.where));
    for (const k of ["A1", "A2", "connector -220", "connector 0", "connector 220", "side -440", "side 440", "stub"]) expect(kinds.has(k)).toBe(true);
  });

  // One target for 100 enemies is not a real fight: they would not all fit inside stopDist and the last ones would
  // wait behind the crowd. So the start set is dealt into BATCHES groups that walk at the target together
  // (each group still has neighbours to separate from), and every start point is used once per target.
  const BATCHES = 6;
  for (const target of TARGETS) for (let batch = 0; batch < BATCHES; batch++) {
    test(`target on ${target.name}, group ${batch + 1}/${BATCHES}`, () => {
      const enemies = starts.flatMap((s, i) => {
        if (i % BATCHES !== batch) return [];
        const e = new Enemy(OFFICER, i, mulberry32(i + 1));
        e.x = s.x;
        e.z = s.z;
        return [e];
      });
      const arrived = (e: Enemy) => {
        const d = Math.hypot(target.x - e.x, target.z - e.z);
        return d <= OFFICER.stopDist || (d <= OFFICER.fireRange && hasLineOfSight(e, target, RECTS, R));
      };
      let time = 0;
      const stuckLog: string[] = [];
      while (time < MAX_TIME && !enemies.every(arrived)) {
        for (const e of enemies) {
          think(NAV, e, target, true, enemies, RECTS, DT);
          if (e.stuck && !stuckLog.some((l) => l.startsWith(`${e.slot} `))) stuckLog.push(`${e.slot} ${starts[e.slot].where} (${starts[e.slot].x},${starts[e.slot].z}) at (${e.x.toFixed(1)},${e.z.toFixed(1)}) t=${time.toFixed(0)}`); // the game would respawn him
        }
        time += DT;
      }
      const lost = enemies.map((e) => (arrived(e) ? null : `${starts[e.slot].where} (${starts[e.slot].x},${starts[e.slot].z}) now (${e.x.toFixed(0)},${e.z.toFixed(0)})`)).filter(Boolean);
      expect(lost).toEqual([]);
      expect(stuckLog).toEqual([]); // nobody needed the respawn fallback
    }, 120000);
  }
});

describe("pathLength", () => {
  test("on the same road it is the straight distance", () => {
    expect(pathLength({ x: -50, z: 3 }, { x: 70, z: -4 })).toBeCloseTo(Math.hypot(120, 7));
  });
  test("between roads it goes through the junctions", () => {
    expect(pathLength({ x: -100, z: 0 }, { x: -100, z: AV2_Z })).toBeCloseTo(360); // 100 to the connector, 160 along it, 100 back
    expect(pathLength({ x: 20, z: 0 }, { x: 0, z: 40 })).toBeCloseTo(60); // along A1 to the junction, then up the connector
  });
  test("is never shorter than the straight line", () => {
    for (const a of NAV_NODES) for (const b of NAV_NODES) expect(pathLength(a, b)).toBeGreaterThanOrEqual(Math.hypot(a.x - b.x, a.z - b.z) - 1e-9);
    const a = { x: 30, z: 40 };
    const b = { x: 225, z: 100 };
    expect(pathLength(a, b)).toBeGreaterThanOrEqual(Math.hypot(a.x - b.x, a.z - b.z));
  });
});
