import { describe, expect, test } from "bun:test";
import { chances, draw, requeue } from "./draw";

const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));

describe("chances", () => {
  test("each place has half the chance of the one before, at any length, and they add up to 1", () => {
    for (const n of [1, 2, 5, 6, 9, 25]) {
      const c = chances({ queue: letters(n) }).map((x) => x.chance);
      for (let i = 1; i < n; i++) expect(c[i] / c[i - 1]).toBeCloseTo(0.5);
      expect(c.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    }
  });
  test("nine places are weights 512 to 2", () => {
    chances({ queue: letters(9) }).forEach(({ chance }, i) => expect(chance).toBeCloseTo(2 ** (9 - i) / 1022));
  });
  test("the ratio can change: 1 makes them all the same", () => {
    expect(chances({ queue: ["a", "b"], ratio: 1 }).map((x) => x.chance)).toEqual([0.5, 0.5]);
  });
});

describe("draw", () => {
  test("an empty queue gives nothing", () => {
    expect(draw({ queue: [] })).toBeNull();
  });
  test("every place is drawn as often as its chance says", () => {
    const queue = letters(6);
    const steps = 63 * 100; // evenly spread numbers instead of luck
    const count: Record<string, number> = {};
    for (let i = 0; i < steps; i++) {
      const item = draw({ queue, random: () => (i + 0.5) / steps })!;
      count[item] = (count[item] ?? 0) + 1;
    }
    expect(count).toEqual({ a: 3200, b: 1600, c: 800, d: 400, e: 200, f: 100 });
  });
  test("the ends of the range are the first and the last place", () => {
    expect(draw({ queue: letters(9), random: () => 0 })).toBe("a");
    expect(draw({ queue: letters(9), random: () => 0.99999 })).toBe("i");
  });
});

describe("requeue", () => {
  const all = letters(6);
  test("what is taken leaves, the rest keeps its order", () => {
    expect(requeue({ queue: all, all, taken: ["a", "c"] })).toEqual(["b", "d", "e", "f"]);
  });
  test("what is given back goes to the end, behind what was given back before", () => {
    const first = requeue({ queue: ["c", "d", "e", "f"], all, taken: ["b", "c"] }); // c in place of a
    expect(first).toEqual(["d", "e", "f", "a"]);
    expect(requeue({ queue: first, all, taken: ["c", "d"] })).toEqual(["e", "f", "a", "b"]); // d in place of b
  });
  test("a new item joins at the end", () => {
    expect(requeue({ queue: ["b"], all: ["a", "b", "z"], taken: ["a"] })).toEqual(["b", "z"]);
  });
  test("the queue given is left alone", () => {
    const queue = letters(3);
    requeue({ queue, all: queue, taken: ["a"] });
    expect(queue).toEqual(letters(3));
  });
});
