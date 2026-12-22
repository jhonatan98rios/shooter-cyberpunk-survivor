import { describe, expect, test } from "bun:test";
import { PANAMERA } from "../config/cars";
import { rectFromCentre } from "../core/collision";
import { Car, type Pedals } from "./car";

const GAS: Pedals = { throttle: 1, steer: 0, handbrake: false };
const make = (x = 0, z = 0, yaw = 0) => new Car(PANAMERA, { x, z, yaw });
const run = (car: Car, s: number, pedals: Pedals | null, rects = [] as ReturnType<typeof rectFromCentre>[], others: Car[] = []) => {
  for (let t = 0; t < s; t += 1 / 30) car.update(1 / 30, pedals, rects, others);
};

describe("Car", () => {
  test("drives forward (+Z at yaw 0) and stays under its top speed", () => {
    const car = make();
    run(car, 20, GAS);
    expect(car.x).toBeCloseTo(0, 6);
    expect(car.z).toBeGreaterThan(300);
    expect(car.speed).toBeGreaterThan(PANAMERA.maxSpeed * 0.9);
    expect(car.speed).toBeLessThanOrEqual(PANAMERA.maxSpeed);
  });
  test("steering right turns right, and the other way in reverse", () => {
    const car = make();
    run(car, 1, { ...GAS, steer: 1 });
    expect(car.x).toBeLessThan(-0.5); // facing +Z, right is -X
    expect(car.yaw).toBeLessThan(0);
    const back = make();
    run(back, 1, { throttle: -1, steer: 1, handbrake: false });
    expect(back.speed).toBeLessThan(0);
    expect(back.yaw).toBeGreaterThan(0);
  });
  test("brakes, then reverses", () => {
    const car = make();
    run(car, 3, GAS);
    run(car, 6, { ...GAS, throttle: -1 });
    expect(car.speed).toBeCloseTo(-PANAMERA.reverseSpeed, 1);
  });
  test("comes to a full stop with nobody inside", () => {
    const car = make();
    run(car, 3, GAS);
    run(car, 6, null);
    expect(car.moving).toBe(false);
  });
  test("a wall stops it, at full speed and with a slow frame", () => {
    const car = make();
    for (let i = 0; i < 300; i++) car.update(0.05, GAS, [rectFromCentre(0, 100, 40, 0.6)]);
    expect(car.z).toBeLessThan(100 - PANAMERA.half.z + 0.1);
    expect(car.z).toBeGreaterThan(90);
    expect(Math.abs(car.speed)).toBeLessThan(1);
  });
  test("slides along a wall it hits at an angle", () => {
    for (const yaw of [0.3, 0.8]) {
      const car = make(0, 0, yaw); // the wall is ahead to the left
      run(car, 5, GAS, [rectFromCentre(6, 0, 2, 400)]);
      expect(car.z).toBeGreaterThan(50);
      expect(Math.abs(car.yaw)).toBeLessThan(0.05);
    }
  });
  test("does not drive through another car", () => {
    const car = make();
    const parked = make(0, 20);
    run(car, 4, GAS, [], [car, parked]);
    expect(car.z).toBeLessThan(20 - 2 * PANAMERA.half.z + 0.6);
    expect(parked.z).toBe(20);
  });
  test("enough bullets break it; a broken car does not drive, and reset repairs it", () => {
    const car = make(3, 4, 1);
    expect(car.takeDamage(PANAMERA.health - 1)).toEqual({ head: false, killed: false });
    expect(car.takeDamage(20)).toEqual({ head: false, killed: true });
    expect(car.hp).toBe(0);
    expect(car.takeDamage(20)).toBeNull();
    run(car, 1, GAS);
    expect(car.x).toBe(3);
    car.reset();
    expect([car.hp, car.broken, car.z]).toEqual([PANAMERA.health, false, 4]);
  });
  test("explodes once per life", () => {
    const car = make();
    expect(car.explode()).toBe(false);
    car.takeDamage(PANAMERA.health);
    expect([car.explode(), car.explode()]).toEqual([true, false]);
    car.reset();
    expect(car.explode()).toBe(false);
    car.takeDamage(PANAMERA.health);
    expect(car.explode()).toBe(true);
  });
  test("keeps people out, also when it is turned", () => {
    const car = make(10, 5, Math.PI / 2); // long side along X
    const p = { x: 12, z: 5.5 };
    expect(car.pushOut(p, 0.4)).toBe(true);
    expect(car.distanceTo(p)).toBeCloseTo(0.4, 6);
    expect(p.z).toBeCloseTo(5 + PANAMERA.half.x + 0.4, 6);
    expect(car.pushOut({ x: 10, z: 8 }, 0.4)).toBe(false);
  });
  test("someone walking straight at its side gets around it", () => {
    const car = make();
    for (const goalZ of [-6, -1, 0, 3]) {
      const p = { x: 4, z: 0 };
      for (let i = 0; i < 400; i++) {
        const d = Math.hypot(-10 - p.x, goalZ - p.z);
        if (d < 0.2) break;
        p.x += ((-10 - p.x) / d) * 0.1;
        p.z += ((goalZ - p.z) / d) * 0.1;
        car.pushOut(p, 0.4, 0.05);
      }
      expect(p.x).toBeLessThan(-9);
    }
  });
});
