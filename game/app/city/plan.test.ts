import { describe, expect, test } from "bun:test";
import { FENCE_T, FENCES, LOTS, type Lot } from "./plan";

// Layout invariants: buildings never overlap each other, ids are unique, fences seal gaps without
// sitting inside a building.

type Box = { x0: number; x1: number; z0: number; z1: number };

// ground footprint of a lot: the front edge is on `line`, the depth runs away from the street
function footprint(l: Lot): Box {
  if (l.side === "N") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line - l.d, z1: l.line };
  if (l.side === "S") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line, z1: l.line + l.d };
  if (l.side === "E") return { x0: l.line, x1: l.line + l.d, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
  return { x0: l.line - l.d, x1: l.line, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
}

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
});
