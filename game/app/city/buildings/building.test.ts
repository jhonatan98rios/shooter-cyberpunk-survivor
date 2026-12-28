import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { PANAMERA } from "../config/cars";
import { Car } from "../cars/car";
import { moveCars } from "../cars/motion";
import { ASSETS } from "../config/assets";
import { AV_HALF, LOTS, ROADS, SIDEWALK_W } from "../maps/downtown/plan";
import { LOTS as SUBURB_LOTS } from "../maps/suburb/plan";
import { DESTRUCTIBLE } from "../config/buildings";
import { EXPLOSIONS } from "../config/explosions";
import { WEAPONS } from "../config/weapons";
import { blastDamage, isAt, isOnStreet, isRammed, isUnder, reach } from "./building";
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
  const missiles = (health: number) => Math.ceil(health / EXPLOSIONS.missile.damage);
  test.each(Object.values(DESTRUCTIBLE).filter((d) => !d.thin))("the last missile of a magazine brings the $name down, not the one before", ({ health }) => {
    const { damage } = EXPLOSIONS.missile;
    const { magSize } = WEAPONS.launcher;
    expect(damage * (magSize - 1)).toBeLessThan(health);
    expect(damage * magSize).toBeGreaterThan(health);
  });
  test("the suburb is easier: a missile for a house and two for a shop", () => {
    for (const house of ["house_01", "house_02", "house_03"] as const) expect(missiles(DESTRUCTIBLE[house]!.health)).toBe(1);
    for (const shop of ["market_01", "workshop_01"] as const) expect(missiles(DESTRUCTIBLE[shop]!.health)).toBe(2);
  });
  test("a car that drives into the wall rams it, one that hits another car beside it does not", () => {
    const hit = (cars: Car[], rects: { x0: number; x1: number; z0: number; z1: number }[]) => {
      const calls: [boolean, boolean][] = [];
      for (let i = 0; i < 60; i++) moveCars(1 / 60, cars, rects, undefined, (car, _, wall) => calls.push([wall, isRammed(box, car.circles())]));
      return calls;
    };
    const rolling = (z: number, vz: number) => Object.assign(new Car(PANAMERA, { x: 0, z, yaw: 0 }), { vz });
    expect(hit([rolling(-14, 20)], [{ x0: -5, x1: 5, z0: -5, z1: 5 }])).toEqual([[true, true]]);
    expect(hit([rolling(-40, 20), rolling(-30, 0)], [])[0]).toEqual([false, false]);
  });
  test("every destructible model stands on one of the maps", () => {
    for (const asset of Object.keys(DESTRUCTIBLE)) {
      expect(ASSETS).toHaveProperty(asset);
      expect([...LOTS, ...SUBURB_LOTS].some((l) => l.asset === asset)).toBe(true);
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
    expect(isOnStreet({ x0: -60, x1: -55, z0: line + 1, z1: line + 9 }, ROADS, SIDEWALK_W)).toBe(false);
    expect(isOnStreet({ x0: -60, x1: -55, z0: line - 1, z1: line + 9 }, ROADS, SIDEWALK_W)).toBe(false); // hangs over a little
    expect(isOnStreet({ x0: -60, x1: -55, z0: line - 4, z1: line + 9 }, ROADS, SIDEWALK_W)).toBe(true);
    expect(isOnStreet({ x0: -60, x1: -55, z0: -2, z1: 2 }, ROADS, SIDEWALK_W)).toBe(true);
  });
});
