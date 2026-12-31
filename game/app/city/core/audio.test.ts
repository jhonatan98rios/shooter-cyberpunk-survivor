import { describe, expect, test } from "bun:test";
import { loudness } from "./audio";

describe("loudness", () => {
  test("silent at one end, untouched at the other, and always rising", () => {
    expect(loudness(0)).toBe(0);
    expect(loudness(1)).toBe(1);
    for (let v = 0.05; v < 1; v += 0.05) expect(loudness(v)).toBeGreaterThan(loudness(v - 0.05));
  });
  test("the middle of the slider sounds like about half: 10 to 12 dB less", () => {
    const db = 20 * Math.log10(loudness(0.5));
    expect(db).toBeLessThan(-10);
    expect(db).toBeGreaterThan(-12.1);
  });
});
