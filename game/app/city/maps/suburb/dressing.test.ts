import { describe, expect, test } from "bun:test";
import { PANAMERA } from "../../config/cars";
import { rectFromCentre, resolveCircle } from "../../core/collision";
import { faultyLevel } from "../../world/lamps";
import { parkingSpots } from "./parking";
import { CROSSING, CROSSINGS, HOUSE_LINE, HOUSES, LAMP_SPOTS, LENGTH, MANSION, onKerb, spans, START, STREET_HALF } from "./plan";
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
      expect(Math.abs(z) + PANAMERA.half.x).toBeLessThan(STREET_HALF);
      for (const c of CROSSINGS) expect(Math.abs(x - c)).toBeGreaterThan(CROSSING.stop + PANAMERA.half.z);
      expect(Math.hypot(x - START.x, z - START.z)).toBeGreaterThan(3);
    }
  });
  test("lamps stand on the sidewalk, clear of the houses", () => {
    const rects = [...HOUSES, ...MANSION].map((h) => rectFromCentre(h.x, h.z, h.sx, h.sz));
    for (const l of LAMP_SPOTS) {
      expect(onKerb(l.x, l.z)).toBe(true);
      expect(resolveCircle({ ...l }, 0.2, rects)).toBe(false);
    }
    expect(onKerb(0, 0)).toBe(false);
    expect(onKerb(0, HOUSE_LINE + 1)).toBe(false);
  });
  test("strings of bulbs cross the street, high over everybody's head", () => {
    expect(STRINGS.length).toBeGreaterThan(8);
    for (const { from, to } of STRINGS) expect(Math.sign(from.z)).toBe(-Math.sign(to.z));
    expect(hang(0.5)).toBeGreaterThan(5.9);
  });
  test("a faulty lamp gives its full light most of the time, and does fail", () => {
    const levels = Array.from({ length: 6000 }, (_, i) => faultyLevel(i / 60, 2));
    const full = levels.filter((l) => l === 1).length / levels.length;
    expect(full).toBeGreaterThan(0.8);
    expect(full).toBeLessThan(0.97);
  });
});
