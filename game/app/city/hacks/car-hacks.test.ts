import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { moveCars } from "../cars/motion";
import { PANAMERA, POLICE_CAR, POLICE_RANGER } from "../config/cars";
import { CAR_HACK } from "../config/hacks";
import { createCarHacks } from "./car-hacks";

const DT = 1 / 60;

describe("a hacked car", () => {
  for (const type of [PANAMERA, POLICE_CAR, POLICE_RANGER]) {
    test(`${type.model.split("/").pop()} goes round to its left, for 3 s, and then stops`, () => {
      const car = new Car(type, { x: 0, z: 0, yaw: 0 });
      const hacks = createCarHacks();
      hacks.start(car, CAR_HACK);
      let t = 0;
      let reach = 0;
      while (hacks.has(car)) {
        hacks.update(DT);
        moveCars(DT, [car], [], hacks.drivers());
        reach = Math.max(reach, Math.hypot(car.x, car.z));
        t += DT;
      }
      expect(t).toBeCloseTo(CAR_HACK.time, 1);
      expect(car.yaw).toBeGreaterThan(1.6 * Math.PI); // yaw grows anticlockwise seen from above
      expect(car.x).toBeGreaterThan(-1); // the circle is on its left, which is +X
      expect(reach).toBeLessThan(13);
      for (t = 0; t < 6; t += DT) moveCars(DT, [car], [], hacks.drivers());
      expect(car.moving).toBe(false);
    });
  }

  test("a car that breaks is not driven any more", () => {
    const car = new Car(PANAMERA, { x: 0, z: 0, yaw: 0 });
    const hacks = createCarHacks();
    hacks.start(car, CAR_HACK);
    car.takeDamage(1e6);
    expect(hacks.update(DT)).toEqual([]);
    expect(hacks.has(car)).toBe(false);
  });

  test("a driver keeps the steering that gets weaker with speed", () => {
    const turn = (fullLock?: boolean) => {
      const car = new Car(PANAMERA, { x: 0, z: 0, yaw: 0 });
      for (let t = 0; t < 3; t += DT) car.drive(DT, { throttle: car.speed < 12 ? 1 : 0, steer: -1, handbrake: false, fullLock });
      return car.yaw;
    };
    expect(turn()).toBeLessThan(1.2 * Math.PI);
    expect(turn(true)).toBeGreaterThan(1.8 * Math.PI);
  });
});
