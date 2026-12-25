import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { ASSETS, AV_HALF, LOTS, SIDEWALK_W } from "../plan";
import { DESTRUCTIBLE } from "../config/buildings";
import { EXPLOSIONS } from "../config/explosions";
import { blastDamage, isAt, isOnStreet, isUnder, reach } from "./building";
import type { FallingBlock } from "./fall";

const box = { min: { x: -5, y: 0, z: -5 }, max: { x: 5, y: 20, z: 5 } };
const missile = { radius: 7, damage: 320, push: 0 };

const block = (half: [number, number, number], at: [number, number, number], turn = new THREE.Quaternion()): FallingBlock => ({
  block: { id: "b", at: new THREE.Vector3(), points: new Float32Array(), half: new THREE.Vector3(...half) },
  position: new THREE.Vector3(...at), rotation: turn, velocity: new THREE.Vector3(), speed: 0, lost: 0,
});
const under = (b: FallingBlock, x: number, z: number) => isUnder(b, x, z, 0.4, new THREE.Vector3(), new THREE.Quaternion());

describe("damage", () => {
  test("a bullet on the wall counts, one in front of it does not", () => {
    expect(isAt(box, { x: 5.01, y: 3, z: 0 })).toBe(true);
    expect(isAt(box, { x: 7, y: 3, z: 0 })).toBe(false);
  });
  test("an explosion on the wall does all its damage, wherever on it", () => {
    expect(blastDamage(box, { x: 5, y: 18, z: 4 }, missile)).toBeCloseTo(320);
  });
  test("it fades with the distance to the nearest wall and stops at its radius", () => {
    const near = blastDamage(box, { x: 8, y: 1, z: 0 }, missile);
    expect(near).toBeLessThan(320);
    expect(near).toBeGreaterThan(0);
    expect(blastDamage(box, { x: 12.1, y: 1, z: 0 }, missile)).toBe(0);
  });
  test("the fourth missile brings the tower down, not the third", () => {
    const { damage } = EXPLOSIONS.missile;
    expect(damage * 3).toBeLessThan(DESTRUCTIBLE.brutalist!.health);
    expect(damage * 4).toBeGreaterThanOrEqual(DESTRUCTIBLE.brutalist!.health);
  });
  test("every destructible model stands somewhere in the city", () => {
    for (const asset of Object.keys(DESTRUCTIBLE)) {
      expect(ASSETS).toHaveProperty(asset);
      expect(LOTS.some((l) => l.asset === asset)).toBe(true);
    }
  });
});

describe("blocks", () => {
  test("reach follows the turn of the block", () => {
    const lying = block([1, 5, 2], [0, 0, 0], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
    const r = reach(lying, new THREE.Vector3());
    expect(r.x).toBeCloseTo(5);
    expect(r.y).toBeCloseTo(1);
    expect(r.z).toBeCloseTo(2);
  });
  test("somebody is under a block only when it is down at him", () => {
    expect(under(block([2, 2, 2], [0, 2, 0]), 1, 0)).toBe(true);
    expect(under(block([2, 2, 2], [0, 9, 0]), 1, 0)).toBe(false);
    expect(under(block([2, 2, 2], [0, 2, 0]), 4, 0)).toBe(false);
  });
  test("only what reaches past the building line is on the street", () => {
    const line = AV_HALF + SIDEWALK_W; // the first avenue runs along x at z = 0
    expect(isOnStreet({ x0: -60, x1: -55, z0: line + 1, z1: line + 9 }, SIDEWALK_W)).toBe(false);
    expect(isOnStreet({ x0: -60, x1: -55, z0: line - 1, z1: line + 9 }, SIDEWALK_W)).toBe(false); // hangs over a little
    expect(isOnStreet({ x0: -60, x1: -55, z0: line - 4, z1: line + 9 }, SIDEWALK_W)).toBe(true);
    expect(isOnStreet({ x0: -60, x1: -55, z0: -2, z1: 2 }, SIDEWALK_W)).toBe(true);
  });
});
