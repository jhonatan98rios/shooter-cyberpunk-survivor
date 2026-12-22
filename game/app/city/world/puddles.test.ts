import { describe, expect, test } from "bun:test";
import { puddleNoise } from "./puddles";

describe("puddleNoise", () => {
  const size = 128;
  const data = puddleNoise(size);
  const mask = (x: number, y: number) => data[(y * size + x) * 4];

  test("covers part of the street, not all of it", () => {
    let wet = 0;
    for (let i = 0; i < data.length; i += 4) wet += data[i] / 255;
    const share = wet / (size * size);
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.6);
  });

  test("repeats without a seam: the step across the edge is no bigger than steps inside", () => {
    const step = (x0: number, x1: number) => {
      let sum = 0;
      for (let y = 0; y < size; y++) sum += Math.abs(mask(x0, y) - mask(x1, y));
      return sum;
    };
    let inside = 0;
    for (let x = 1; x < size; x++) inside = Math.max(inside, step(x - 1, x));
    expect(step(size - 1, 0)).toBeLessThanOrEqual(inside);
  });
});
