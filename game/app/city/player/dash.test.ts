import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { Car } from "../cars/car";
import { PANAMERA } from "../config/cars";
import { PLAYER } from "../config/player";
import type { Rect } from "../core/collision";
import { createDash } from "./dash";
import { createDoubleTap } from "./double-tap";
import { createMovement } from "./movement";

const D = PLAYER.dash;
const STILL = { forward: 0, strafe: 0, run: false };

describe("a double tap", () => {
  test("is two presses close together, and a third starts again", () => {
    const tap = createDoubleTap(0.3);
    expect([0, 200, 400, 1000, 1301, 1500].map(tap)).toEqual([false, true, false, false, false, true]);
  });
});

describe("the dash", () => {
  // Dashes ahead (-Z) and goes on until it is over
  const run = (dt: number, { rects = [], car = null, y = 0 }: { rects?: Rect[]; car?: Car | null; y?: number } = {}) => {
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, rects, undefined, (p, r, reach) => !!car && car.hullTop > reach && car.pushOut(p, r), undefined, (p, reach) => car?.topAt(p, reach) ?? 0);
    m.enter(0, 0, 0);
    if (y) {
      m.jump();
      while (m.feet() < y) m.update(1 / 60, STILL);
    }
    const dash = createDash();
    expect(dash.start(0)).toBe(true);
    let t = 0;
    while (dash.active()) {
      m.update(dt, STILL, dash.update(dt));
      t += dt;
    }
    return { at: m.position(), t };
  };

  test("covers its distance in its time at any frame rate", () => {
    for (const dt of [1 / 240, 1 / 60, 1 / 30, 0.05]) {
      const { at, t } = run(dt);
      expect(at[0]).toBeCloseTo(0, 6);
      expect(at[1]).toBeCloseTo(-D.distance, 4);
      expect(t).toBeLessThan(D.time + dt + 1e-9);
    }
  });
  test("goes the way he looks", () => {
    const dash = createDash();
    dash.start(Math.PI / 2);
    const by = dash.update(0.05)!;
    expect(by.x).toBeLessThan(0);
    expect(by.z).toBeCloseTo(0, 6);
  });
  test("a thin fence stops it, in the slowest frames too", () => {
    const fence = { x0: -20, x1: 20, z0: -3.05, z1: -3 };
    for (const dt of [1 / 60, 0.05]) expect(run(dt, { rects: [fence] }).at[1]).toBeCloseTo(-3 + PLAYER.radius, 3);
  });
  test("a car stops it on the ground, not above it", () => {
    const car = new Car(PANAMERA, { x: 0, z: -4, yaw: Math.PI / 2 });
    expect(run(1 / 60, { car }).at[1]).toBeGreaterThan(-4);
    expect(run(1 / 60, { car, y: 2.5 }).at[1]).toBeCloseTo(-D.distance, 4);
  });
  test("has to charge again, unless a new run starts", () => {
    const dash = createDash();
    dash.start(0);
    expect(dash.start(0)).toBe(false);
    for (let t = 0; t < D.cooldown - 0.1; t += 0.05) dash.update(0.05);
    expect(dash.active()).toBe(false);
    expect(dash.start(0)).toBe(false);
    expect(dash.charge()).toBeLessThan(1);
    dash.update(0.05);
    dash.update(0.05);
    dash.update(0.05);
    expect(dash.charge()).toBe(1);
    expect(dash.start(0)).toBe(true);
    dash.reset();
    expect(dash.active()).toBe(false);
    expect(dash.start(0)).toBe(true);
  });
  test("the picture shows it only around the dash", () => {
    const dash = createDash();
    expect(dash.rush()).toBe(0);
    dash.start(0);
    dash.update(0.1);
    expect(dash.rush()).toBe(1);
    for (let i = 0; i < 10; i++) dash.update(0.05);
    expect(dash.rush()).toBe(0);
  });
});
