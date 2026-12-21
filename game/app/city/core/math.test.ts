import { describe, expect, test } from "bun:test";
import { angleDiff, easeInOut, mulberry32, rand, randIn, turnToward } from "./math";

describe("mulberry32", () => {
  test("same seed gives the same sequence", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });
  test("different seeds differ", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
  test("values stay in [0, 1)", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("rand / randIn", () => {
  test("map the rng output into the range", () => {
    expect(rand(10, 20, () => 0)).toBe(10);
    expect(rand(10, 20, () => 0.5)).toBe(15);
    expect(randIn([2, 4], () => 0.25)).toBe(2.5);
  });
});

describe("easeInOut", () => {
  test("endpoints and midpoint", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
  });
});

describe("angleDiff", () => {
  test("takes the short way round", () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(0, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    expect(angleDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6); // across the ±PI seam
    expect(angleDiff(-3, 3)).toBeCloseTo(6 - 2 * Math.PI);
  });
  test("zero for equal angles, also a full turn apart", () => {
    expect(angleDiff(1, 1)).toBeCloseTo(0);
    expect(angleDiff(0, 2 * Math.PI)).toBeCloseTo(0);
  });
});

describe("turnToward", () => {
  test("does not overshoot the target", () => {
    expect(turnToward(0, 0.1, 1)).toBeCloseTo(0.1);
  });
  test("moves at most maxStep", () => {
    expect(turnToward(0, 2, 0.5)).toBeCloseTo(0.5);
    expect(turnToward(0, -2, 0.5)).toBeCloseTo(-0.5);
  });
  test("goes across the seam the short way", () => {
    expect(turnToward(3, -3, 0.1)).toBeCloseTo(3.1);
  });
});
