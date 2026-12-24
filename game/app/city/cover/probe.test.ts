import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { PANAMERA } from "../config/cars";
import { createCover } from "./probe";

// Side on: the car lies along Z, 1.95 m wide, bonnet at 0.975 m, roof at 1.405 m.
const car = new Car(PANAMERA, { x: 0, z: 0, yaw: 0 });
const cover = createCover({ cars: [car] });
const line = (y: number, z = 0, to = y) => [{ x: -5, y, z }, { x: 5, y: to, z }] as const;

describe("createCover", () => {
  test("a low line stops at the near side of the car", () => {
    const hit = cover(...line(0.6))!;
    expect(hit.car).toBe(car);
    expect(hit.distance).toBeCloseTo(5 - 1.95 / 2, 6);
    expect(hit.point.x).toBeCloseTo(-1.95 / 2, 6);
    expect(hit.point.y).toBeCloseTo(0.6, 6);
  });
  test("a line at gun height passes over the bonnet, not through the cabin", () => {
    expect(cover(...line(1.2, 2))).toBeNull();
    expect(cover(...line(1.2))?.distance).toBeCloseTo(5 - 1.5 / 2, 6);
    expect(cover(...line(1.5))).toBeNull(); // over the roof
  });
  test("the slope counts: down to somebody crouching right behind the bonnet", () => {
    expect(cover({ x: -10, y: 1.35, z: 2 }, { x: 1.5, y: 1.35, z: 2 })).toBeNull();
    expect(cover({ x: -10, y: 1.35, z: 2 }, { x: 1.5, y: 0.6, z: 2 })).not.toBeNull();
  });
  test("only what is between the two points counts", () => {
    expect(cover({ x: -5, y: 0.6, z: 0 }, { x: -1.5, y: 0.6, z: 0 })).toBeNull();
    expect(cover({ x: 1.5, y: 0.6, z: 0 }, { x: 5, y: 0.6, z: 0 })).toBeNull();
    expect(cover({ x: -5, y: 0.6, z: 4 }, { x: 5, y: 0.6, z: 4 })).toBeNull(); // past the nose
    expect(cover({ x: 0, y: 0.6, z: 0 }, { x: 5, y: 0.6, z: 0 })?.distance).toBe(0); // starts inside
  });
  test("turns with the car", () => {
    const across = createCover({ cars: [new Car(PANAMERA, { x: 0, z: 0, yaw: Math.PI / 2 })] });
    expect(across(...line(0.6))?.distance).toBeCloseTo(5 - 4.95 / 2, 6);
  });
  test("the nearest of several cars, wherever it is in the list", () => {
    const near = new Car(PANAMERA, { x: -3, z: 0, yaw: 0 });
    expect(createCover({ cars: [car, near] })(...line(0.6))?.car).toBe(near);
    expect(createCover({ cars: [near, car] })(...line(0.6))?.car).toBe(near);
  });
  test("raised by the ground under it, and one car can be left out", () => {
    expect(createCover({ cars: [car], ground: () => 0.16 })(...line(1.05, 2))).not.toBeNull();
    expect(cover(...line(1.05, 2))).toBeNull();
    expect(createCover({ cars: [car], ignore: () => car })(...line(0.6))).toBeNull();
  });
});
