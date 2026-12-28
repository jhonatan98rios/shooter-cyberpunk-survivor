import { describe, expect, test } from "bun:test";
import { rectFromCentre, resolveCircle } from "../../core/collision";
import { PLAYER } from "../../config/player";
import { hasLineOfSight } from "../../enemies/nav";
import type { House } from "../types";
import { EAST, EDGE_Z, FENCES, FOOT_NAV, HOUSE_LINE, HOUSES, LENGTH, MANSION, START, WEST } from "./plan";

const ALL = [...HOUSES, ...MANSION];

const rect = (h: House) => rectFromCentre(h.x, h.z, h.sx, h.sz);
// m between two houses, 0 when they touch
const gap = (a: House, b: House) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.sx + b.sx) / 2), Math.max(0, Math.abs(a.z - b.z) - (a.sz + b.sz) / 2));

describe("the suburb", () => {
  test("houses are 4 to 6 m high and shops up to 8, off the street and inside the walls", () => {
    expect(new Set(HOUSES.map((h) => h.h))).toEqual(new Set([4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8]));
    for (const h of ALL) {
      const r = rect(h);
      if (r.x1 > -LENGTH && r.x0 < LENGTH) expect(Math.min(Math.abs(r.z0), Math.abs(r.z1))).toBeGreaterThanOrEqual(HOUSE_LINE);
      expect(r.x0).toBeGreaterThan(WEST + 1);
      expect(r.x1).toBeLessThan(EAST - 1);
      expect(Math.max(Math.abs(r.z0), Math.abs(r.z1))).toBeLessThan(EDGE_Z - 1);
    }
  });
  test("there is room to walk between any two of them", () => {
    HOUSES.forEach((a, i) => HOUSES.slice(i + 1).forEach((b) => expect(gap(a, b)).toBeGreaterThan(2 * PLAYER.radius)));
  });
  test("houses close both ends of the street", () => {
    const across = (from: number, to: number) => ALL.some((h) => { const r = rect(h); return r.x0 >= from && r.x1 <= to && r.z0 <= -1 && r.z1 >= -1; });
    expect(across(WEST, -LENGTH)).toBe(true);
    expect(across(LENGTH, EAST)).toBe(true);
  });
  test("every roof can be reached with the super jump, from the street or over other roofs", () => {
    const J = PLAYER.jump.height;
    const reached = new Set(ALL.filter((h) => h.h <= J));
    for (const at of reached) for (const h of ALL) if (gap(at, h) <= 5 && h.h - at.h <= J) reached.add(h); // a set also visits what is added on the way
    expect(reached.size).toBe(ALL.length);
  });
  test("on foot there is a free way along every road and alley, and all of them are connected", () => {
    const solids = [...ALL.map(rect), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
    for (const r of FOOT_NAV.roads) r.nodes.slice(1).forEach((b, i) => expect(hasLineOfSight(r.nodes[i], b, solids, 0.45)).toBe(true));
    for (const n of FOOT_NAV.nodes) expect(FOOT_NAV.pathLength(FOOT_NAV.nodes[0], n)).toBeLessThan(Infinity);
    expect(FOOT_NAV.roads.filter((r) => r.axis === "z").length).toBeGreaterThan(20);
  });
  test("he starts in the open", () => {
    expect(resolveCircle({ x: START.x, z: START.z }, PLAYER.radius, ALL.map(rect))).toBe(false);
  });
});
