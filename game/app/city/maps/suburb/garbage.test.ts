import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ASSETS } from "../../config/assets";
import { PANAMERA } from "../../config/cars";
import { PATROL } from "../../config/patrols";
import { PLAYER } from "../../config/player";
import { rectFromCentre, resolveCircle, roofUnder, type Rect } from "../../core/collision";
import { EYES } from "../../enemies/enemy";
import { hasLineOfSight } from "../../enemies/nav";
import { shapeOf } from "../lot";
import { GARBAGE } from "./garbage";
import { buildNeon } from "./neon";
import { parkingSpots } from "./parking";
import { CROSSING, CROSSINGS, FENCES, FOOT_NAV, LAMP_SPOTS, LOTS, onKerb, START, STREET_HALF, STREET_Z } from "./plan";

const SHAPES = GARBAGE.map(shapeOf);
const HOUSES = LOTS.flatMap(shapeOf);
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
const fromStreet = (z: number) => Math.abs(Math.abs(z) - STREET_Z); // m from the middle of the nearer street

describe("the garbage of the suburb", () => {
  test("is a few skips on the asphalt and more piles on the sidewalks", () => {
    const of = (asset: string) => GARBAGE.flatMap((l, i) => (l.asset === asset ? [SHAPES[i]] : []));
    expect(of("skip_01").length).toBe(4);
    expect(of("pile_01").length).toBe(16);
    expect(new Set(GARBAGE.map((l) => l.id)).size).toBe(GARBAGE.length);
    for (const r of of("skip_01").flat()) for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) expect(onKerb(x, z)).toBe(false);
    for (const r of of("pile_01").flat()) for (const x of [r.x0, r.x1]) for (const z of [r.z0, r.z1]) expect(onKerb(x, z)).toBe(true);
  });
  test("keeps clear of the parked cars, the lamps, the crossings and the start", () => {
    const cars = parkingSpots(PANAMERA).map((c) => rectFromCentre(c.x, c.z, 2 * PANAMERA.half.z, 2 * PANAMERA.half.x));
    for (const r of SHAPES.flat()) {
      for (const c of cars) expect(gap(r, c)).toBeGreaterThan(0.6);
      for (const l of LAMP_SPOTS) expect(gap(r, rectFromCentre(l.x, l.z, 0.3, 0.3))).toBeGreaterThan(0.2);
      for (const x of CROSSINGS) expect(Math.min(Math.abs(r.x0 - x), Math.abs(r.x1 - x))).toBeGreaterThan(CROSSING.clear);
      expect(gap(r, rectFromCentre(START.x, START.z, 0, 0))).toBeGreaterThan(5);
    }
  });
  test("no light of the neon is so close that it burns it out", () => {
    const low = buildNeon().points.filter((p) => p.y < 5);
    for (const [first] of SHAPES) for (const p of low) expect(Math.hypot((first.x0 + first.x1) / 2 - p.x, (first.z0 + first.z1) / 2 - p.z)).toBeGreaterThan(2.9);
  });
  test("leaves the police their lane, and people the sidewalk", () => {
    const widest = Math.max(...PATROL.cars.map((c) => c.type.half.x));
    for (const r of SHAPES.flat()) {
      expect(Math.min(fromStreet(r.z0), fromStreet(r.z1))).toBeGreaterThan(STREET_HALF - PATROL.laneInset + widest + 1);
      for (const h of HOUSES) expect(gap(r, h)).toBeGreaterThan(2 * PLAYER.radius);
    }
  });
  test("no way on foot is blocked", () => {
    const solids = [...SHAPES.flat(), ...HOUSES, ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
    const blocked = FOOT_NAV.roads.flatMap((r) => r.nodes.slice(1).flatMap((b, i) => (hasLineOfSight(r.nodes[i], b, solids, 0.45) ? [] : [[r.nodes[i], b]])));
    expect(blocked).toEqual([]);
  });
  test("a skip hides who crouches behind it, and he can stand on it", () => {
    const i = GARBAGE.findIndex((l) => l.asset === "skip_01");
    const [tub] = SHAPES[i];
    const x = (tub.x0 + tub.x1) / 2;
    const shooter = { x, z: tub.z1 + 12, y: EYES };
    expect(hasLineOfSight(shooter, { x, z: tub.z0 - 0.5, y: PLAYER.crouch.eyeHeight }, [tub])).toBe(false);
    expect(tub.top!).toBeLessThan(PLAYER.jump.height);
    expect(roofUnder({ x, z: (tub.z0 + tub.z1) / 2 }, PLAYER.radius, SHAPES[i], PLAYER.jump.height)).toBe(tub.top!);
    expect(resolveCircle({ x, z: tub.z1 }, PLAYER.radius, SHAPES[i], PLAYER.jump.step)).toBe(true); // on foot it is a wall
  });
});

// The models (art/buildings/export_suburb.py), read without a browser.
describe.each(["skip_01", "pile_01"] as const)("the model of %s", (id) => {
  const file = readFileSync(`public/3D/${ASSETS[id].file}.glb`);
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8"));
  const parts = gltf.meshes.flatMap((m: { primitives: object[] }) => m.primitives) as { attributes: Record<string, number>; indices: number; material: number }[];
  test("is as big as ASSETS says, and stands on the ground", () => {
    const at = (key: "min" | "max", axis: number) => Math[key](...parts.map((p) => gltf.accessors[p.attributes.POSITION][key][axis] as number));
    const { w, h, d } = ASSETS[id];
    [w, h, d].forEach((v, axis) => expect(Math.abs(at("max", axis) - at("min", axis) - v)).toBeLessThan(0.02));
    expect(Math.abs(at("min", 1))).toBeLessThan(0.001);
  });
  test("is two draw calls, light, with textures the light tiers keep", () => {
    expect(parts.length).toBe(2);
    const body = gltf.materials.find((m: { name: string }) => m.name === "Suburb_Body");
    expect(body.emissiveTexture).toBeDefined();
    expect(parts.reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0)).toBeLessThan(9100);
    expect(file.length).toBeLessThan(500_000);
  });
});
