import { describe, expect, test } from "bun:test";
import { PANAMERA, PARKING } from "../../config/cars";
import { ASPHALT, LOTS, nearJunction, AVENUES, onKerb, SIDE_X } from "./plan";
import { footprint } from "../lot";
import { Car } from "../../cars/car";
import { parkingSpots } from "./parking";

const spots = parkingSpots(PANAMERA);
const corners = (s: (typeof spots)[number]) => {
  const car = new Car(PANAMERA, s);
  const { x, z } = PANAMERA.half;
  return [[x, z], [-x, z], [x, -z], [-x, -z]].map(([a, b]) => car.toWorld({ x: a, z: b }));
};

describe("Parking", () => {
  test("a good number of cars, the same every time", () => {
    expect(spots.length).toBeGreaterThan(40);
    expect(spots.length).toBeLessThan(120);
    expect(parkingSpots(PANAMERA)).toEqual(spots);
  });
  test("every car is on the asphalt, out of the buildings", () => {
    for (const s of spots) {
      for (const p of corners(s)) {
        expect(ASPHALT.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)).toBe(true);
        expect(LOTS.some((l) => { const r = footprint(l); return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1; })).toBe(false);
      }
    }
  });
  test("both side avenues have some, and none stands on a kerb (the bends are round)", () => {
    for (const x of [-SIDE_X, SIDE_X]) expect(spots.some((s) => Math.abs(s.x - x) < 12 && s.z > 18 && s.z < 142)).toBe(true);
    for (const s of spots) for (const p of corners(s)) expect(onKerb(p.x, p.z)).toBe(false);
  });
  test("none in a crossing, none touching another", () => {
    for (const a of AVENUES) for (const s of spots) if (Math.abs(s.z - a.z) < 12) expect(nearJunction(a.z, s.x, PARKING.junctionClear)).toBe(false);
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2 * PANAMERA.half.z)));
  });
});
