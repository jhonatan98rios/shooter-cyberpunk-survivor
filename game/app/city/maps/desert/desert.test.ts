import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { rectFromCentre, resolveCircle, type Rect } from "../../core/collision";
import { groundAt, hillBetween, setGround } from "../../core/ground";
import { createHitWorld } from "../../core/hits";
import { mulberry32 } from "../../core/math";
import { hasLineOfSight, type Point } from "../../enemies/nav";
import { spawnPoint } from "../../enemies/spawn";
import { createJump } from "../../player/jump";
import { ASSETS } from "../../config/assets";
import { ROBOT, URUBU } from "../../config/machines";
import { footprint, shapeOf } from "../lot";
import { DESERT } from ".";
import { duneHeight, FINE, HALF } from "./dunes";
import { dunes, FENCES, FIRES, GROUPS, NAV, RUINS, START, WALLS } from "./plan";
import { onLoop, ROUND } from "./riders";
import { buildTerrain } from "./terrain";

beforeAll(() => setGround(DESERT.ground!));
afterAll(() => setGround(null)); // the other maps are flat

const rects: Rect[] = [...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)), ...WALLS];
const places = Array.from({ length: 4000 }, (_, i) => ({ x: ((i * 7919) % (2 * HALF.x)) - HALF.x, z: ((i * 104729) % (2 * HALF.z)) - HALF.z + 0.37 }));

describe("the dunes", () => {
  test("are over the flat ground plane everywhere, with high and low parts", () => {
    const heights = places.map((p) => dunes(p.x, p.z));
    expect(Math.min(...heights)).toBeGreaterThan(1);
    expect(Math.max(...heights)).toBeGreaterThan(18);
    expect(Math.max(...heights)).toBeLessThan(40);
  });
  test("can be walked: no steps and no walls", () => {
    for (const { x, z } of places) for (const [dx, dz] of [[0.5, 0], [0, 0.5]]) expect(Math.abs(dunes(x + dx, z + dz) - dunes(x, z)) / 0.5).toBeLessThan(1.5);
  });
  test("go on without a gap where the stored part ends", () => {
    for (let z = -FINE.z; z <= FINE.z; z += 48) expect(Math.abs(dunes(FINE.x - 0.01, z) - duneHeight(FINE.x + 0.01, z, GROUPS))).toBeLessThan(0.6);
  });
  test("bullets stop on the sand, exactly on its height", () => {
    const hits = createHitWorld();
    const terrain = buildTerrain();
    terrain.updateMatrixWorld(true);
    hits.addSolid(terrain);
    const ray = new THREE.Raycaster();
    for (const { x, z } of places.slice(0, 200)) {
      const from = new THREE.Vector3(x, dunes(x, z) + 1.7, z);
      ray.set(from, new THREE.Vector3(Math.sin(x), -0.2, Math.cos(x)).normalize());
      const [hit, more] = ray.intersectObjects(hits.solid, true);
      expect(more).toBeUndefined();
      expect(hit.face!.normal.y).toBeGreaterThan(0);
      expect(hit.point.y).toBeCloseTo(dunes(hit.point.x, hit.point.z), 5);
      // nothing in the way before it
      for (let k = 0.05; k < 0.95; k += 0.05) {
        const p = from.clone().lerp(hit.point, k);
        expect(p.y).toBeGreaterThan(dunes(p.x, p.z) - 0.05);
      }
    }
    ray.set(new THREE.Vector3(0, 60, 0), new THREE.Vector3(0, 1, 0));
    expect(ray.intersectObjects(hits.solid, true).length).toBe(0);
  });
});

describe("on the dunes", () => {
  test("a hill hides people from each other, and only with their heights known", () => {
    const hidden = places.slice(0, 400).filter((a) => {
      const b = { x: a.x, z: a.z + 120 };
      const eye = (p: { x: number; z: number }) => ({ ...p, y: groundAt(p.x, p.z) + 1.5 });
      expect(hillBetween(a, b)).toBe(false);
      return hillBetween(eye(a), eye(b));
    });
    expect(hidden.length).toBeGreaterThan(100);
    expect(hidden.length).toBeLessThan(400);
  });
  test("he keeps his feet on the ground while he runs down", () => {
    const jump = createJump();
    let z = START.z - 60;
    jump.reset(dunes(START.x, z));
    for (let i = 0; i < 600; i++) {
      z += 9 / 60;
      jump.update(1 / 60, dunes(START.x, z), 0.25 + (9 / 60) * 1.5);
      expect(jump.feet()).toBeCloseTo(dunes(START.x, z), 5);
    }
  });
});

describe("the desert", () => {
  test("he starts on open sand inside the line", () => {
    expect(resolveCircle({ x: START.x, z: START.z }, 2, rects)).toBe(false);
    expect(Math.abs(START.x)).toBeLessThan(HALF.x);
    expect(Math.abs(START.z)).toBeLessThan(HALF.z - 5);
  });
  test("every ruin is inside the line, reaches into the sand all around and sticks out of it", () => {
    RUINS.forEach((lot) => {
      for (const r of shapeOf(lot)) {
        expect(Math.max(-r.x0, r.x1)).toBeLessThan(HALF.x);
        expect(Math.max(-r.z0, r.z1)).toBeLessThan(HALF.z);
        for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) expect(lot.y!, `${lot.id} hangs over the sand`).toBeLessThan(dunes(x, z));
      }
    });
  });
  test("no ruin stands in another one", () => {
    const shapes = RUINS.map(shapeOf);
    shapes.forEach((a, i) => shapes.slice(i + 1).forEach((b, k) => {
      const hit = a.some((p) => b.some((q) => p.x0 < q.x1 && q.x0 < p.x1 && p.z0 < q.z1 && q.z0 < p.z1));
      expect(hit, `${RUINS[i].id} and ${RUINS[i + 1 + k].id}`).toBe(false);
    }));
  });
  test("fires and cars stand on free sand", () => {
    for (const f of FIRES) expect(resolveCircle({ ...f }, 1.2, WALLS), `fire at ${f.x}, ${f.z}`).toBe(false);
    for (const { pose } of DESERT.parkedCars()) expect(resolveCircle({ x: pose.x, z: pose.z }, 2, rects), `car at ${pose.x}, ${pose.z}`).toBe(false);
  });
  test("the Urubus ride around it, always outside the line and without a jump", () => {
    for (let s = 0; s < ROUND; s += 2) {
      for (const side of [-4, 0, 4]) {
        const [a, b] = [onLoop(s, side), onLoop(s + 0.1, side)];
        expect(Math.abs(a.x) > HALF.x + 10 || Math.abs(a.z) > HALF.z + 10).toBe(true);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.12);
        expect((b.x - a.x) * Math.sin(a.yaw) + (b.z - a.z) * Math.cos(a.yaw)).toBeGreaterThan(0.09); // looks where it goes
      }
    }
  });
  test("there is a way on foot to anywhere, clear of the ruins", () => {
    expect(NAV.nodes.length).toBeGreaterThan(300);
    const from = { x: START.x, z: START.z };
    for (const g of GROUPS) {
      const to = NAV.roadPoint({ x: g.x, z: g.z });
      const path = [from, ...NAV.findPath(from, to)];
      expect(NAV.pathLength(from, to), `to ${g.x}, ${g.z}`).toBeLessThan(1500); // Infinity: no way
      for (let i = 2; i < path.length - 1; i++) expect(hasLineOfSight(path[i - 1], path[i], WALLS, 0.5), `on the way to ${g.x}, ${g.z}`).toBe(true);
    }
  });
});

test("no ruin hangs over the sand: the blocks at its foot reach into it everywhere", () => {
  for (const l of RUINS) {
    const { x0, x1, z0, z1 } = footprint(l);
    let lowest = Infinity;
    for (let i = 0; i <= 12; i++) for (let k = 0; k <= 12; k++) lowest = Math.min(lowest, dunes(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * k) / 12));
    expect(l.y! + ASSETS[l.asset].buried! - lowest).toBeWithin(-0.5, 1);
  }
});

describe("somebody comes, anywhere among the ruins", () => {
  const kinds = [ROBOT, URUBU] as const;
  const places = (S: (typeof kinds)[number]["spawn"]) => {
    const rng = mulberry32(5);
    let searches = 0;
    const nav = { ...NAV, measure: (p: Point) => (searches++, NAV.measure(p)), pathLength: () => (searches++, 0), findPath: () => (searches++, []) };
    return GROUPS.flatMap((g) => Array.from({ length: 12 }, (_, i) => {
      const [a, r] = [rng() * 6.28, rng() * 30];
      const me = { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r };
      searches = 0;
      const p = spawnPoint(nav, me, { x: Math.sin(a * 3), z: Math.cos(a * 3) }, i % 4, S, rng, rects);
      return { far: Math.hypot(p.x - me.x, p.z - me.z), searches };
    }));
  };
  test("with one search of the map at most: one for each place it tries froze the game", () => {
    for (const k of kinds) expect(Math.max(...places(k.spawn).map((p) => p.searches))).toBeLessThanOrEqual(1);
  });
  test("and near enough not to count as lost at once", () => {
    for (const k of kinds) for (const p of places(k.spawn)) expect(p.far).toBeLessThan(k.lost);
  });
});
