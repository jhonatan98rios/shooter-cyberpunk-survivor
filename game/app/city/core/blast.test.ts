import { describe, expect, test } from "bun:test";
import { blastAt } from "./blast";

const O = { x: 0, y: 0, z: 0 };
const BLAST = { radius: 8, damage: 100 };

describe("blastAt", () => {
  test("damage falls to 30% at the edge and stops there", () => {
    expect(blastAt(O, O, BLAST)?.damage).toBe(100);
    expect(blastAt(O, { x: 4, y: 0, z: 0 }, BLAST)?.damage).toBeCloseTo(65);
    expect(blastAt(O, { x: 0, y: 0, z: 8 }, BLAST)?.damage).toBeCloseTo(30);
    expect(blastAt(O, { x: 8.01, y: 0, z: 0 }, BLAST)).toBeNull();
  });
});
