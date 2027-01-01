import { describe, expect, test } from "bun:test";
import { CARS, PANAMERA } from "../config/cars";
import { OFFICER, SOLDIER, TROOPER } from "../config/enemies";
import { rectFromCentre } from "../core/collision";
import { Car, runOverDamage, type Pedals } from "./car";
import { moveCars } from "./motion";

const GAS: Pedals = { throttle: 1, steer: 0, handbrake: false };
const make = (x = 0, z = 0, yaw = 0) => new Car(PANAMERA, { x, z, yaw });
const run = (car: Car, s: number, pedals: Pedals | null, rects = [] as ReturnType<typeof rectFromCentre>[], others: Car[] = []) => {
  for (let t = 0; t < s; t += 1 / 30) moveCars(1 / 30, [car, ...others], rects, pedals ? new Map([[car, pedals]]) : undefined);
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
    for (let i = 0; i < 300; i++) moveCars(0.05, [car], [rectFromCentre(0, 100, 40, 0.6)], new Map([[car, GAS]]));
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

describe("Car.impact", () => {
  const { x: hx, z: hz } = PANAMERA.half;
  const R = 0.4;
  const DT = 1 / 60;
  const moving = (vx: number, vz: number, yaw = 0) => Object.assign(make(0, 0, yaw), { vx, vz });

  test("the bumper hits at the speed of the car, in both directions", () => {
    expect(moving(0, 20).impact({ x: 0.3, z: hz + R - 0.2 }, R, DT)).toBeCloseTo(20);
    expect(moving(0, -8).impact({ x: 0, z: -hz - R + 0.1 }, R, DT)).toBeCloseTo(8);
  });
  test("turns with the car", () => {
    expect(moving(20, 0, Math.PI / 2).impact({ x: hz + R - 0.2, z: 0 }, R, DT)).toBeCloseTo(20);
  });
  test("a slow frame at top speed still counts", () => {
    expect(moving(0, PANAMERA.maxSpeed).impact({ x: 0, z: hz + R - PANAMERA.maxSpeed * 0.05 }, R, 0.05)).toBeCloseTo(PANAMERA.maxSpeed);
  });
  test("walking into the side or the back of a passing car is no hit", () => {
    expect(moving(0, 20).impact({ x: hx + R - 0.1, z: 0 }, R, DT)).toBe(0);
    expect(moving(0, 20).impact({ x: 0, z: -hz - R + 0.1 }, R, DT)).toBe(0);
  });
  test("a sideways slide hits with the side, at the speed of the slide", () => {
    expect(moving(9, 3).impact({ x: hx + R - 0.1, z: 0 }, R, DT)).toBeCloseTo(9);
  });
  test("nothing out of reach, and nothing from a parked car", () => {
    expect(moving(0, 20).impact({ x: 0, z: hz + R + 0.1 }, R, DT)).toBe(0);
    expect(make().impact({ x: 0, z: hz }, R, DT)).toBe(0);
  });
});

describe("Car.impact with somebody who is fast himself", () => {
  const { x: hx, z: hz } = PANAMERA.half;
  const R = 0.7;
  const car = (vz: number) => Object.assign(make(), { vz });
  // The speed of the first hit while he rides on and the car drives on.
  const meet = (vz: number, from: { x: number; z: number }, own: { x: number; z: number }, dt: number) => {
    const c = car(vz);
    const p = { ...from };
    for (let t = 0; t < 2; t += dt) {
      c.z += vz * dt;
      p.x += own.x * dt;
      p.z += own.z * dt;
      const v = c.impact(p, R, dt, own);
      if (v) return v;
      if (c.distanceTo(p) === 0) return 0; // inside
    }
    return 0;
  };

  test("both speeds count, at any frame rate and wherever the frame falls", () => {
    for (const dt of [1 / 20, 1 / 30, 1 / 60]) {
      for (let k = 0; k < 1; k += 0.05) {
        expect(meet(18, { x: 0.3, z: 20 + k }, { x: 0, z: -21 }, dt)).toBeCloseTo(39); // head-on
        expect(meet(0, { x: 0.3, z: 15 + k }, { x: 0, z: -15 }, dt)).toBeCloseTo(15); // parked, from the front
        expect(meet(0, { x: 12 + k, z: 0.5 }, { x: -15, z: 0 }, dt)).toBeCloseTo(15); // parked, into the door
        expect(meet(4, { x: -12 - k, z: 2 }, { x: 15, z: 0 }, dt)).toBeCloseTo(15); // slow, into the door
      }
    }
  });
  test("one who rides along with the car is not hit", () => {
    expect(car(15).impact({ x: 0, z: hz + R - 0.1 }, R, 1 / 60, { x: 0, z: 15 })).toBe(0);
    expect(car(20).impact({ x: 0, z: hz + R - 0.1 }, R, 1 / 60, { x: 0, z: 15 })).toBeCloseTo(5);
    expect(car(0).impact({ x: hx + R - 0.1, z: 0 }, R, 1 / 60, { x: 15, z: 0 })).toBe(0); // on his way off
  });
});

describe("Car.shove", () => {
  test("throws him ahead faster than the car, and out to the side he was on", () => {
    const car = Object.assign(make(), { vz: 10 });
    expect(car.shove({ x: 0, z: 3 }).x).toBeCloseTo(0);
    expect(car.shove({ x: 0, z: 3 }).z).toBeGreaterThan(10);
    expect(car.shove({ x: 0.8, z: 3 }).x).toBeGreaterThan(1);
    expect(car.shove({ x: -0.8, z: 3 }).x).toBeLessThan(-1);
  });
  test("works for a car facing any way, also in reverse", () => {
    const car = Object.assign(make(0, 0, 1), { vx: -8 });
    expect(car.shove({ x: -3, z: 0.5 }).x).toBeLessThan(-8);
    expect(car.shove({ x: -3, z: 0.5 }).z).toBeGreaterThan(0);
  });
});

describe("runOverDamage", () => {
  test("nothing below the minimum speed, then more the faster it goes", () => {
    expect(runOverDamage(CARS.runOver.minSpeed - 0.1)).toBe(0);
    expect(runOverDamage(CARS.runOver.minSpeed)).toBeGreaterThan(0);
    expect(runOverDamage(20)).toBeGreaterThan(runOverDamage(10));
  });
  test("weak enemies die at city speed, a soldier only near top speed", () => {
    expect(runOverDamage(11)).toBeGreaterThan(OFFICER.health);
    expect(runOverDamage(11)).toBeLessThan(TROOPER.health);
    expect(runOverDamage(25)).toBeLessThan(SOLDIER.health);
    expect(runOverDamage(PANAMERA.maxSpeed * 0.9)).toBeGreaterThan(SOLDIER.health);
  });
});
