import { describe, expect, test } from "bun:test";
import { OLD_CAR, OLD_TRUCK, PANAMERA } from "../../config/cars";
import { resolveCircle } from "../../core/collision";
import { faultyLevel } from "../../world/lamps";
import { parkedCars, parkingSpots } from "./parking";
import { shapeOf } from "../lot";
import { CROSSING, CROSSINGS, LAMP_SPOTS, LENGTH, LOTS, onKerb, spans, START, STREET_HALF, STREET_Z } from "./plan";
import { hang, STRINGS } from "./strings";

describe("the street of the suburb", () => {
  test("the pieces between the crossings cover the street and keep clear of them", () => {
    const parts = spans(CROSSING.clear);
    expect(parts.length).toBe(CROSSINGS.length + 1);
    expect(parts[0][0]).toBe(-LENGTH);
    expect(parts.at(-1)![1]).toBe(LENGTH);
    for (const [a, b] of parts) for (const c of CROSSINGS) expect(c <= a - CROSSING.clear + 1e-9 || c >= b + CROSSING.clear - 1e-9).toBe(true);
  });
  test("cars are parked on the asphalt, off the crossings and not on top of the player", () => {
    const spots = parkingSpots(PANAMERA);
    expect(spots.length).toBeGreaterThan(8);
    for (const { x, z } of spots) {
      expect(Math.abs(Math.abs(z) - STREET_Z) + PANAMERA.half.x).toBeLessThan(STREET_HALF);
      expect(Math.abs(x) + PANAMERA.half.z).toBeLessThan(LENGTH);
      for (const c of CROSSINGS) expect(Math.abs(x - c)).toBeGreaterThan(CROSSING.stop + PANAMERA.half.z);
      expect(Math.hypot(x - START.x, z - START.z)).toBeGreaterThan(3);
    }
  });
  test("they are old cars and trucks, but for two, and every one fits its place", () => {
    const cars = parkedCars();
    expect(cars.filter((c) => c.type === PANAMERA).length).toBe(2);
    expect(cars.filter((c) => c.type === OLD_TRUCK).length).toBe(6);
    expect(cars.filter((c) => c.type === OLD_CAR).length).toBe(cars.length - 8);
    expect(cars.map((c) => c.pose)).toEqual(parkingSpots(PANAMERA));
    for (const { type } of cars) {
      expect(type.half.x).toBeLessThanOrEqual(PANAMERA.half.x);
      expect(type.half.z).toBeLessThanOrEqual(PANAMERA.half.z);
    }
  });
  test("every colour is there, with a load and without", () => {
    for (const type of [OLD_CAR, OLD_TRUCK]) {
      const looks = parkedCars().flatMap((c) => (c.type === type ? [`${c.look!.skin} ${c.look!.load}`] : []));
      expect([...new Set(looks)].sort()).toEqual(["0 false", "0 true", "1 false", "1 true", "2 false", "2 true"]);
      expect(type.skins!.length).toBe(2);
    }
  });
  test("lamps stand on the sidewalk, clear of the houses", () => {
    const rects = LOTS.flatMap(shapeOf);
    for (const l of LAMP_SPOTS) {
      expect(onKerb(l.x, l.z)).toBe(true);
      expect(resolveCircle({ ...l }, 0.2, rects)).toBe(false);
    }
  });
  test("strings of bulbs cross one of the streets, high over everybody's head", () => {
    expect(STRINGS.length).toBeGreaterThan(8);
    for (const { from, to } of STRINGS) {
      expect(Math.sign(from.z)).toBe(Math.sign(to.z));
      expect(Math.abs(from.z - to.z)).toBeGreaterThan(2 * STREET_HALF);
    }
    expect(hang(0.5)).toBeGreaterThan(5.9);
  });
  test("a faulty lamp gives its full light most of the time, and does fail", () => {
    const levels = Array.from({ length: 6000 }, (_, i) => faultyLevel(i / 60, 2));
    const full = levels.filter((l) => l === 1).length / levels.length;
    expect(full).toBeGreaterThan(0.8);
    expect(full).toBeLessThan(0.97);
  });
});
