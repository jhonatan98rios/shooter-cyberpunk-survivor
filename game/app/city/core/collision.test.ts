import { describe, expect, test } from "bun:test";
import { clearShare, rectFromCentre, resolveCircle, roofUnder } from "./collision";

const wall = rectFromCentre(0, 0, 10, 2); // x -5..5, z -1..1

describe("rectFromCentre", () => {
  test("builds the corners from centre and size", () => {
    expect(wall).toEqual({ x0: -5, x1: 5, z0: -1, z1: 1 });
  });
});

describe("resolveCircle", () => {
  test("leaves a free circle alone", () => {
    const p = { x: 0, z: 5 };
    expect(resolveCircle(p, 0.4, [wall])).toBe(false);
    expect(p).toEqual({ x: 0, z: 5 });
  });
  test("pushes an overlapping circle out to exactly its radius", () => {
    const p = { x: 0, z: 1.2 };
    expect(resolveCircle(p, 0.4, [wall])).toBe(true);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(1.4);
  });
  test("pushes away from a corner along the diagonal", () => {
    const p = { x: 5.1, z: 1.1 };
    resolveCircle(p, 0.4, [wall]);
    expect(Math.hypot(p.x - 5, p.z - 1)).toBeCloseTo(0.4);
    expect(p.x).toBeGreaterThan(5);
    expect(p.z).toBeGreaterThan(1);
  });
  test("a centre inside leaves through the nearest side", () => {
    const p = { x: 4.5, z: 0 }; // 0.5 from the +x side
    resolveCircle(p, 0.4, [wall]);
    expect(p.x).toBeCloseTo(5.4);
    expect(p.z).toBeCloseTo(0);
  });
  test("a circle between two walls ends up outside both", () => {
    const a = rectFromCentre(0, 0, 10, 2);
    const b = rectFromCentre(0, 2.6, 10, 2); // z 1.6..3.6, gap 0.6 wide, narrower than a 0.8 circle
    const p = { x: 0, z: 1.3 };
    resolveCircle(p, 0.4, [a, b]);
    for (const r of [a, b]) {
      const cx = Math.max(r.x0, Math.min(p.x, r.x1));
      const cz = Math.max(r.z0, Math.min(p.z, r.z1));
      // may not satisfy both when the gap is too small, but must never end deep inside one
      expect(Math.hypot(p.x - cx, p.z - cz)).toBeGreaterThan(0.2);
    }
  });
});

describe("clearShare", () => {
  const wall = [{ x0: 4, x1: 5, z0: -5, z1: 5 }];
  test("stops at the first rectangle", () => expect(clearShare({ x: 0, z: 0 }, { x: 8, z: 0 }, wall)).toBeCloseTo(0.5, 6));
  test("is 1 when nothing is in the way", () => {
    expect(clearShare({ x: 0, z: 0 }, { x: 3, z: 0 }, wall)).toBe(1);
    expect(clearShare({ x: 0, z: 0 }, { x: -8, z: 0 }, wall)).toBe(1);
    expect(clearShare({ x: 0, z: 6 }, { x: 8, z: 6 }, wall)).toBe(1);
  });
});

describe("roofs", () => {
  const house = { ...rectFromCentre(0, 0, 10, 10), top: 3 };
  test("one within reach does not stop a circle and holds it", () => {
    const p = { x: 5.2, z: 0 };
    expect(resolveCircle(p, 0.4, [house], 3)).toBe(false);
    expect(roofUnder(p, 0.4, [house], 3)).toBe(3);
  });
  test("one out of reach is a wall, also for who says nothing about his reach", () => {
    expect(roofUnder({ x: 0, z: 0 }, 0.4, [house], 2.9)).toBe(0);
    for (const reach of [2.9, undefined]) {
      const p = { x: 5.2, z: 0 };
      expect(resolveCircle(p, 0.4, [house], reach)).toBe(true);
      expect(p.x).toBeCloseTo(5.4, 6);
    }
  });
  test("a rectangle without a roof stops everybody and holds nobody", () => {
    const wall = rectFromCentre(0, 0, 10, 10);
    expect(resolveCircle({ x: 5.2, z: 0 }, 0.4, [wall], 100)).toBe(true);
    expect(roofUnder({ x: 0, z: 0 }, 0.4, [wall], 100)).toBe(0);
  });
  test("the highest one within reach counts, and next to a house there is only the street", () => {
    const low = { ...rectFromCentre(5, 0, 10, 10), top: 2 };
    expect(roofUnder({ x: 2, z: 0 }, 0.4, [house, low], 5)).toBe(3);
    expect(roofUnder({ x: 2, z: 0 }, 0.4, [house, low], 2.5)).toBe(2);
    expect(roofUnder({ x: 0, z: 5.4 }, 0.4, [house, low], 5)).toBe(0);
  });
});
