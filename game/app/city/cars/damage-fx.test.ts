import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { CARS, PANAMERA } from "../config/cars";
import { Car } from "./car";
import { createDamageFx, onFire, smokeLevel } from "./damage-fx";

describe("damage of a car, seen", () => {
  test("smoke starts at its share of the health and gets worse", () => {
    expect(smokeLevel(1)).toBe(0);
    expect(smokeLevel(CARS.smoke.from)).toBe(0);
    expect(smokeLevel(0.3)).toBeGreaterThan(smokeLevel(0.6));
    expect(smokeLevel(0)).toBe(1);
  });
  test("flames only when it is about to blow up, not after", () => {
    expect([1, 0.5, CARS.smoke.fireFrom, 0.01, 0].map(onFire)).toEqual([false, false, true, true, false]);
  });
  test("only damaged cars near the viewer smoke, and it stops when repaired", () => {
    const world = new THREE.Scene();
    const fx = createDamageFx(world);
    const [smoke, flames] = world.children as THREE.InstancedMesh[];
    const car = new Car(PANAMERA, { x: 0, z: 0, yaw: 0 });
    const run = (s: number, viewer = { x: 0, z: 0 }) => {
      for (let t = 0; t < s; t += 1 / 30) fx.update(1 / 30, [car], () => 0, viewer);
    };
    run(2);
    expect(smoke.count).toBe(0);
    car.takeDamage(PANAMERA.health * 0.4);
    run(2, { x: CARS.smoke.distance + 1, z: 0 });
    expect(smoke.count).toBe(0);
    run(2);
    expect(smoke.count).toBeGreaterThan(0);
    expect(flames.count).toBe(0);
    car.takeDamage(PANAMERA.health * 0.5);
    run(2);
    expect(flames.count).toBeGreaterThan(0);
    car.takeDamage(PANAMERA.health);
    run(5);
    expect(flames.count).toBe(0);
    expect(smoke.count).toBeLessThanOrEqual(CARS.smoke.count);
    car.reset();
    run(6);
    expect(smoke.count).toBe(0);
  });
});
