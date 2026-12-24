import { describe, expect, test } from "bun:test";
import { ENEMIES } from "../config/enemies";
import { STARS } from "../config/threat";
import { placesAt } from "./places";

describe("places on the street", () => {
  test("by star: 3 of the newest tier, 5 of the one before, the rest shared", () => {
    expect(STARS.map((_, i) => placesAt(i + 1))).toEqual([
      [5, 0, 0, 0, 0],
      [7, 3, 0, 0, 0],
      [7, 5, 3, 0, 0],
      [6, 6, 5, 3, 0],
      [5, 6, 6, 5, 3],
    ]);
  });
  test("they add up to the star's limit, and every star brings a tier of its own", () => {
    expect(STARS.length).toBe(ENEMIES.length);
    STARS.forEach((s, i) => expect(placesAt(i + 1).reduce((a, b) => a + b, 0)).toBe(s.maxAlive));
  });
});
