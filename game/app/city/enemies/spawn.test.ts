import { describe, expect, test } from "bun:test";
import { POLICE } from "../config/enemies";
import { mulberry32 } from "../core/math";
import { AV2_Z, PLAY_HALF_X } from "../plan";
import { spawnPoint } from "./spawn";

const S = POLICE.spawn;
const rng = () => mulberry32(3);

describe("spawnPoint", () => {
  test("on A1, ahead in the facing direction, within the spread", () => {
    const p = spawnPoint({ x: 0, z: 0 }, { x: 1, z: 0 }, 0, S, rng());
    expect(p.x).toBeGreaterThanOrEqual(S.dist);
    expect(Math.abs(p.z)).toBeLessThanOrEqual(S.zSpread);
  });
  test("on A2 the spread is around A2's axis", () => {
    const p = spawnPoint({ x: 0, z: AV2_Z }, { x: -1, z: 0 }, 0, S, rng());
    expect(p.x).toBeLessThanOrEqual(-S.dist);
    expect(Math.abs(p.z - AV2_Z)).toBeLessThanOrEqual(S.zSpread);
  });
  test("on a connector the enemy comes along the street, flipping at the end", () => {
    const p = spawnPoint({ x: 220, z: 80 }, { x: 0, z: 1 }, 0, S, rng());
    expect(Math.abs(p.x - 220)).toBeLessThanOrEqual(S.zSpread);
    expect(p.z).toBeLessThan(80); // ahead (south) would leave the connector: flipped
    expect(p.z).toBeGreaterThan(0);
  });
  test("clamps at the avenue end walls", () => {
    const p = spawnPoint({ x: PLAY_HALF_X - 5, z: 0 }, { x: 1, z: 0 }, 3, S, rng());
    expect(p.x).toBeLessThanOrEqual(PLAY_HALF_X - S.endMargin);
    expect(p.x).toBeGreaterThan(0);
  });
});
