import { describe, expect, test } from "bun:test";
import { CRASH, PANAMERA } from "../config/cars";
import { PLAYER } from "../config/player";
import { rectFromCentre, type Rect } from "../core/collision";
import { Car, type Pedals } from "./car";
import { crash, crashDamage, driverDamage } from "./crash";
import { moveCars } from "./motion";

const GAS: Pedals = { throttle: 1, steer: 0, handbrake: false };
const LONG = 2 * PANAMERA.half.z;
const make = (x = 0, z = 0, yaw = 0, vx = 0, vz = 0) => Object.assign(new Car(PANAMERA, { x, z, yaw }), { vx, vz });
const run = (cars: Car[], s: number, rects: Rect[] = [], driven: Car | null = null) => {
  for (let t = 0; t < s; t += 1 / 60) moveCars(1 / 60, cars, rects, driven ? new Map([[driven, GAS]]) : undefined);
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

describe("off-centre hits", () => {
  test("a hit on a corner turns the driver's car away and spins both", () => {
    for (const side of [1, -1]) {
      const a = make(0, 0, 0, 0, 20);
      const b = make(1.1 * side, LONG);
      run([a, b], 1.5, [], a);
      expect(a.x * side).toBeLessThan(-0.5);
      expect(b.x * side).toBeGreaterThan(1.3);
      expect(Math.abs(a.yaw)).toBeGreaterThan(0.1);
      expect(Math.abs(b.yaw)).toBeGreaterThan(0.1);
    }
  });
  test("a hit on the rear half of the side swings that end away", () => {
    const b = make();
    run([make(4, -1.6, -Math.PI / 2, -15, 0), b], 1);
    expect(b.x).toBeLessThan(-1);
    expect(b.yaw).toBeGreaterThan(0.2); // its tail goes to -X, so its nose to +X
  });
  test("a blow does not add energy", () => {
    const energy = (c: Car) => (c.type.mass * (c.vx ** 2 + c.vz ** 2) + c.inertia * c.yawRate ** 2) / 2;
    for (let i = 0; i < 60; i++) {
      const a = make(0, 0, 0, 0, 20);
      const b = make(Math.sin(i) * 1.9, LONG - 0.6, i * 0.7);
      const before = energy(a) + energy(b);
      crash(a, b);
      expect(energy(a) + energy(b)).toBeLessThanOrEqual(before * (1 + 1e-9));
    }
  });
  test("the spin dies out, and reset clears it", () => {
    const a = make();
    a.yawRate = 5;
    a.loose = 0.5;
    expect(a.moving).toBe(true);
    expect(a.impact({ x: 0, z: 0 }, 0.4, 1 / 60)).toBe(0);
    run([a], 3);
    expect(a.moving).toBe(false);
    a.yawRate = a.loose = 1;
    a.reset();
    expect([a.yawRate, a.loose, a.moving]).toEqual([0, 0, false]);
  });
});

describe("damage", () => {
  const lost = (c: Car) => PANAMERA.health - c.hp;
  test("both cars lose the same, once per crash", () => {
    const a = make(0, 0, 0, 0, 20);
    const b = make(0, LONG + 0.1);
    run([a, b], 5);
    expect(lost(a)).toBeCloseTo(lost(b), 6);
    expect(lost(a)).toBeGreaterThan(crashDamage(19));
    expect(lost(a)).toBeLessThanOrEqual(crashDamage(20));
  });
  test("grows with the speed, and a slow bump does none", () => {
    expect(crashDamage(CRASH.minSpeed - 0.1)).toBe(0);
    expect(crashDamage(20)).toBeGreaterThan(2 * crashDamage(10));
    const a = make(0, 0, 0, 0, 3);
    const b = make(0, LONG + 0.05);
    run([a, b], 3);
    expect([lost(a), lost(b)]).toEqual([0, 0]);
  });
  test("pushing a car with the engine does no harm", () => {
    const a = make();
    const b = make(0, LONG);
    run([a, b], 3, [], a);
    expect([lost(a), lost(b)]).toEqual([0, 0]);
  });
  test("a new car survives one crash at top speed, not two", () => {
    expect(crashDamage(PANAMERA.maxSpeed)).toBeLessThan(PANAMERA.health);
    expect(2 * crashDamage(PANAMERA.maxSpeed)).toBeGreaterThan(PANAMERA.health);
  });
  test("a wall hurts by the speed straight into it: scraping along it hardly does", () => {
    const wall = rectFromCentre(0, 20, 400, 2);
    const straight = make(0, 15, 0, 0, 20);
    run([straight], 2, [wall]);
    expect(lost(straight)).toBeGreaterThan(crashDamage(18));
    expect(lost(straight)).toBeLessThanOrEqual(crashDamage(20));
    const along = make(0, 17.5, Math.PI / 2 - 0.1, 20 * Math.cos(0.1), 20 * Math.sin(0.1));
    run([along], 2, [wall], along);
    expect(along.x).toBeGreaterThan(20);
    expect(lost(along)).toBe(0);
  });
  test("standing against a wall with the pedal down does no harm", () => {
    const a = make(0, 19 - PANAMERA.half.z);
    run([a], 3, [rectFromCentre(0, 20, 40, 2)], a);
    expect(lost(a)).toBe(0);
  });
  test("reports each crash once, for both cars", () => {
    const a = make(0, 0, 0, 0, 20);
    const b = make(0, LONG + 0.1);
    const crashes: [Car, number][] = [];
    for (let i = 0; i < 120; i++) moveCars(1 / 60, [a, b], [], undefined, (car, speed) => crashes.push([car, speed]));
    expect(crashes.map(([car]) => car)).toEqual([a, b]);
    expect(crashes[0][1]).toBe(crashes[1][1]);
  });
  test("the driver feels only a hard one, and survives one at top speed", () => {
    expect(driverDamage(CRASH.driver.minSpeed - 0.1)).toBe(0);
    expect(driverDamage(20)).toBeGreaterThan(driverDamage(10));
    expect(driverDamage(PANAMERA.maxSpeed)).toBeLessThan(PLAYER.hp);
  });
});
