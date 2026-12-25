import { describe, expect, test } from "bun:test";
import { closestToAim } from "./aim";

const FROM = { x: 0, y: 2, z: 0 };
const AHEAD = { x: 0, y: 0, z: 1 };
const pick = (targets: { x: number; y: number; z: number }[]) => closestToAim(FROM, AHEAD, targets, (t) => t, 40, 0.05);

describe("aiming at something small", () => {
  test("the one closest to the crosshair, not the nearest one", () => {
    const [near, straight] = [{ x: 0.4, y: 2, z: 10 }, { x: 0.1, y: 2, z: 30 }];
    expect(pick([near, straight])).toBe(straight);
  });
  test("none too far off, out of range or behind him", () => {
    expect(pick([{ x: 1, y: 2, z: 10 }, { x: 0, y: 2, z: 41 }, { x: 0, y: 2, z: -10 }])).toBeNull();
  });
});
