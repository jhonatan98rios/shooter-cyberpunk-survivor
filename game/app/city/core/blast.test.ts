import { describe, expect, test } from "bun:test";
import { blastAt } from "./blast";

const O = { x: 0, y: 0, z: 0 };
const BLAST = { radius: 8, damage: 100, push: 10 };

describe("blastAt", () => {
  test("damage falls to 30% at the edge and stops there", () => {
    expect(blastAt(O, O, BLAST)?.damage).toBe(100);
    expect(blastAt(O, { x: 4, y: 0, z: 0 }, BLAST)?.damage).toBeCloseTo(65);
    expect(blastAt(O, { x: 0, y: 0, z: 8 }, BLAST)?.damage).toBeCloseTo(30);
    expect(blastAt(O, { x: 8.01, y: 0, z: 0 }, BLAST)).toBeNull();
  });
  test("shoves away from the centre along the ground, less towards the edge", () => {
    const near = blastAt(O, { x: 0, y: 0, z: -2 }, BLAST)!.push;
    expect(near.x).toBeCloseTo(0);
    expect(near.z).toBeCloseTo(-8.25);
    const edge = blastAt(O, { x: 8, y: 0, z: 0 }, BLAST)!.push;
    expect(edge.x).toBeCloseTo(3);
    expect(edge.z).toBeCloseTo(0);
  });
  test("height does not weaken the direction, only the distance counts", () => {
    const { push } = blastAt({ x: 0, y: 3, z: 0 }, { x: 4, y: 0, z: 0 }, BLAST)!;
    expect(Math.hypot(push.x, push.z)).toBeCloseTo(10 * (1 - 0.7 * (5 / 8)));
  });
  test("right on the centre there is no shove", () => {
    expect(blastAt(O, O, BLAST)!.push).toEqual({ x: 0, z: 0 });
  });
});
