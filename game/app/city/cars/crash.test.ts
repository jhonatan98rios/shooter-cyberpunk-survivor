import { describe, expect, test } from "bun:test";
import { PANAMERA } from "../config/cars";
import { rectFromCentre, type Rect } from "../core/collision";
import { Car, type Pedals } from "./car";
import { moveCars } from "./motion";

const GAS: Pedals = { throttle: 1, steer: 0, handbrake: false };
const LONG = 2 * PANAMERA.half.z;
const make = (x = 0, z = 0, yaw = 0, vx = 0, vz = 0) => Object.assign(new Car(PANAMERA, { x, z, yaw }), { vx, vz });
const run = (cars: Car[], s: number, rects: Rect[] = [], driven: Car | null = null) => {
  for (let t = 0; t < s; t += 1 / 60) moveCars(1 / 60, cars, rects, driven, driven && GAS);
};

describe("two cars", () => {
  test("a head-on hit on a parked car shoves it and slows the other one down", () => {
    const a = make(0, 0, 0, 0, 20);
    const b = make(0, LONG + 0.1);
    run([a, b], 0.05);
    expect(b.speed).toBeGreaterThan(10);
    expect(a.speed).toBeLessThan(9);
    expect(a.speed).toBeGreaterThan(4);
    run([a, b], 10);
    expect(b.z).toBeGreaterThan(LONG + 4);
    expect(b.z - a.z).toBeGreaterThanOrEqual(LONG - 0.01);
    expect([a.moving, b.moving]).toEqual([false, false]);
  });
  test("head-on, both moving: both are thrown back", () => {
    const a = make(0, 0, 0, 0, 15);
    const b = make(0, LONG + 0.3, Math.PI, 0, -15);
    run([a, b], 0.1);
    expect(a.vz).toBeLessThan(0);
    expect(b.vz).toBeGreaterThan(0);
  });
  test("the same whichever comes first in the list", () => {
    const go = (flip: boolean) => {
      const a = make(0, 0, 0, 0, 20);
      const b = make(0.5, LONG + 0.1);
      run(flip ? [b, a] : [a, b], 1);
      return [a.x, a.z, b.x, b.z];
    };
    go(true).forEach((v, i) => expect(v).toBeCloseTo(go(false)[i], 6));
  });
  test("a shoved car hits the next one", () => {
    const cars = [make(0, 0, 0, 0, 30), make(0, LONG + 0.5), make(0, 2 * LONG + 1.5)];
    run(cars, 3);
    expect(cars[2].z).toBeGreaterThan(2 * LONG + 2.5);
  });
  test("a wreck is shoved too", () => {
    const b = make(0, LONG + 0.1);
    b.takeDamage(PANAMERA.health);
    run([make(0, 0, 0, 0, 20), b], 2);
    expect(b.z).toBeGreaterThan(LONG + 3);
  });
  test("one against a wall stays out of it, and holds the other one", () => {
    const wall = rectFromCentre(0, 21, 40, 2);
    const a = make();
    const b = make(0, 20 - PANAMERA.half.z - 0.2);
    run([a, b], 6, [wall], a);
    expect(b.z).toBeLessThanOrEqual(20 - PANAMERA.half.z + 0.05);
    expect(b.z - a.z).toBeGreaterThan(LONG - 0.3);
  });
  test("cars that do not touch are left alone", () => {
    const b = make(2.5, 3);
    const moved = moveCars(1 / 60, [make(0, 0, 0, 0, 20), b], []);
    expect(moved.has(b)).toBe(false);
    expect(b.moving).toBe(false);
  });
});
