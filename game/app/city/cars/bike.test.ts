import { afterEach, describe, expect, test } from "bun:test";
import { BIKE } from "../config/bikes";
import { PANAMERA } from "../config/cars";
import { URUBU } from "../config/machines";
import { setGround } from "../core/ground";
import { createCover } from "../cover/probe";
import { fallDamage, hop, lyingShare, tilt } from "./bike";
import { Car } from "./car";
import { moveCars } from "./motion";

const DT = 1 / 60;
const GAS = { throttle: 1, steer: 0, handbrake: false };
const bike = (z = 0) => new Car(BIKE, { x: 0, z, yaw: 0 });
const run = (b: Car, s: number, pedals: typeof GAS | null, others: Car[] = []) => {
  for (let t = 0; t < s; t += DT) {
    const yaw = b.yaw;
    moveCars(DT, [b, ...others], [], pedals ? new Map([[b, pedals]]) : undefined);
    tilt(b, b.yaw - yaw, DT);
  }
};

describe("a motorcycle", () => {
  test("outruns an Urubu who charges", () => {
    const b = bike();
    run(b, 6, GAS);
    expect(b.speed).toBeGreaterThan(URUBU.charge.speed);
  });
  test("leans to the side it turns to, and stands up again", () => {
    const b = bike();
    run(b, 3, GAS);
    run(b, 0.6, { ...GAS, steer: 1 });
    expect(b.yaw).toBeLessThan(0); // to its right
    expect(b.lean).toBeWithin(-URUBU.lean - 0.01, -0.1);
    run(b, 1.5, GAS);
    expect(Math.abs(b.lean)).toBeLessThan(0.05);
  });
  test("slides to a stop on its side, and nobody can drive it there", () => {
    const b = bike();
    b.vz = 15;
    b.lying = true;
    run(b, 3, GAS);
    expect(b.moving).toBe(false);
    expect(b.z).toBeWithin(5, 15);
    expect(lyingShare(b.lean)).toBeGreaterThan(0.95);
  });
  test("is in nobody's way while it lies there", () => {
    const b = bike(8);
    b.lying = true;
    const car = new Car(PANAMERA, { x: 0, z: 0, yaw: 0 });
    car.vz = 20;
    moveCars(0.6, [car, b], []);
    expect([b.z, b.hp, car.hp]).toEqual([8, BIKE.health, PANAMERA.health]);
    const line = [{ x: -5, y: 0.5, z: 8 }, { x: 5, y: 0.5, z: 8 }] as const;
    expect(createCover({ cars: [b] })(...line)).toBeNull();
    b.lying = false;
    expect(createCover({ cars: [b] })(...line)?.car).toBe(b);
  });
  test("a strong crash throws him off and leaves the motorcycle whole, a weak one does neither", () => {
    expect(fallDamage(bike(), 6)).toBeNull();
    expect(fallDamage(bike(), 15)).toBeWithin(10, 40);
    expect(fallDamage(bike(), 50)).toBe(45);
    expect(fallDamage(new Car(PANAMERA, { x: 0, z: 0, yaw: 0 }), 30)).toBeNull();
    const b = bike();
    b.vz = BIKE.maxSpeed;
    let speed = 0;
    moveCars(0.5, [b], [{ x0: -5, x1: 5, z0: 5, z1: 6 }], undefined, (_, v) => (speed = v));
    expect(speed).toBeGreaterThan(20);
    expect(b.broken).toBe(false);
    expect(b.hp).toBeLessThan(BIKE.health * 0.7);
  });
});

describe("over the dunes", () => {
  afterEach(() => setGround(null));
  test("it flies off a crest, keeps its way in the air and lands", () => {
    setGround((_x, z) => (z < 20 ? z * 0.3 : Math.max(0, 6 - (z - 20))));
    const b = bike();
    b.vz = 20;
    let y = 0;
    let top = 0;
    let air = 0;
    for (let t = 0; t < 4; t += DT) {
      moveCars(DT, [b], [], new Map([[b, GAS]]));
      const floor = b.z < 20 ? b.z * 0.3 : Math.max(0, 6 - (b.z - 20));
      y = hop(b, y, floor, DT);
      expect(y).toBeGreaterThanOrEqual(floor);
      top = Math.max(top, y);
      if (b.airborne) air += DT;
    }
    expect(top).toBeGreaterThan(6.3);
    expect(air).toBeWithin(0.4, 2);
    expect(b.airborne).toBe(false);
  });
});
