import { describe, expect, test } from "bun:test";
import { rectFromCentre, resolveCircle } from "../../core/collision";
import { PLAYER } from "../../config/player";
import type { House } from "../types";
import { EDGE_X, EDGE_Z, HOUSE_LINE, HOUSES, START } from "./plan";

const rect = (h: House) => rectFromCentre(h.x, h.z, h.sx, h.sz);
// m between two houses, 0 when they touch
const gap = (a: House, b: House) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.sx + b.sx) / 2), Math.max(0, Math.abs(a.z - b.z) - (a.sz + b.sz) / 2));

describe("the suburb", () => {
  test("houses are 3 to 5 m high, off the street and inside the walls", () => {
    expect(new Set(HOUSES.map((h) => h.h))).toEqual(new Set([3, 3.5, 4, 4.5, 5]));
    for (const h of HOUSES) {
      const r = rect(h);
      expect(Math.min(Math.abs(r.z0), Math.abs(r.z1))).toBeGreaterThanOrEqual(HOUSE_LINE);
      expect(Math.max(Math.abs(r.x0), Math.abs(r.x1))).toBeLessThan(EDGE_X - 1);
      expect(Math.max(Math.abs(r.z0), Math.abs(r.z1))).toBeLessThan(EDGE_Z - 1);
    }
  });
  test("there is room to walk between any two of them", () => {
    HOUSES.forEach((a, i) => HOUSES.slice(i + 1).forEach((b) => expect(gap(a, b)).toBeGreaterThan(2 * PLAYER.radius)));
  });
  test("every roof can be reached with the super jump, from the street or over other roofs", () => {
    const J = PLAYER.jump.height;
    const reached = new Set(HOUSES.filter((h) => h.h <= J));
    for (const at of reached) for (const h of HOUSES) if (gap(at, h) <= 5 && h.h - at.h <= J) reached.add(h); // a set also visits what is added on the way
    expect(reached.size).toBe(HOUSES.length);
  });
  test("he starts in the open", () => {
    expect(resolveCircle({ x: START.x, z: START.z }, PLAYER.radius, HOUSES.map(rect))).toBe(false);
  });
});
