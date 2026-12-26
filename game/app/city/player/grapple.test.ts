import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { Car } from "../cars/car";
import { PANAMERA, POLICE_RANGER } from "../config/cars";
import { PLAYER } from "../config/player";
import type { Rect } from "../core/collision";
import { createGrapple, type P3 } from "./grapple";
import { createMovement } from "./movement";

const H = PLAYER.hook;
const STILL = { forward: 0, strafe: 0, run: false };

// He jumps, waits `rise` s and is pulled to `to`, for as long as it lasts
function ride(to: (t: number) => P3, { rects = [], car = null, dt = 1 / 60, rise = 0.3 }: { rects?: Rect[]; car?: Car | null; dt?: number; rise?: number } = {}) {
  const camera = new THREE.PerspectiveCamera();
  const m = createMovement(camera, rects, undefined, (p, r, reach) => !!car && car.hullTop > reach && car.pushOut(p, r), undefined, (p, reach) => car?.topAt(p, reach) ?? 0);
  m.enter(0, 0, 0);
  m.jump();
  for (let t = 0; t < rise; t += dt) m.update(dt, STILL);
  const g = createGrapple();
  expect(g.start()).toBe(true);
  let t = 0;
  let there = false;
  while (g.active()) {
    const r = g.pull(dt, { x: camera.position.x, y: m.feet(), z: camera.position.z }, to(t));
    t += dt;
    if (!r) break;
    m.pull(r.by, dt);
    there = r.there;
  }
  return { m, camera, t, there, g };
}

describe("the pull of the hook", () => {
  test("takes him there at any frame rate", () => {
    for (const dt of [1 / 144, 1 / 60, 0.05]) {
      const { m, t, there } = ride(() => ({ x: 6, y: 1.5, z: -18 }), { dt });
      expect(there).toBe(true);
      expect(m.position()[0]).toBeCloseTo(6, 4);
      expect(m.position()[1]).toBeCloseTo(-18, 4);
      expect(m.feet()).toBeCloseTo(1.5, 4);
      expect(t).toBeLessThan(19 / H.speed + 2 * dt);
    }
  });
  test("follows what moves", () => {
    expect(ride((t) => ({ x: 12 * t, y: 1.5, z: -15 })).there).toBe(true);
  });
  test("lets go of what it cannot reach in time", () => {
    const { there, t } = ride((t) => ({ x: 0, y: 1.5, z: -20 - 20 * t }));
    expect(there).toBe(false);
    expect(t).toBeLessThan(H.time + 0.1);
  });
  test("a fence stops him, however high he is, in the slowest frames too", () => {
    const fence = { x0: -20, x1: 20, z0: -8.05, z1: -8 };
    for (const dt of [1 / 60, 0.05]) {
      const { m, there, t } = ride(() => ({ x: 0, y: 6, z: -16 }), { rects: [fence], dt });
      expect(there).toBe(false);
      expect(m.position()[1]).toBeGreaterThan(-8);
      expect(t).toBeLessThan(H.time);
    }
  });
  test("gets him onto a car, even from just above the street, and he stands there", () => {
    for (const type of [PANAMERA, POLICE_RANGER])
      for (const rise of [0.02, 0.3]) {
        const car = new Car(type, { x: 0, z: -9, yaw: 1 });
        const roof = car.toWorld({ x: 0, z: car.roof.z });
        const { m, there } = ride(() => ({ ...roof, y: car.roof.top }), { car, rise });
        expect(there).toBe(true);
        m.perch();
        for (let i = 0; i < 30; i++) m.update(1 / 60, STILL);
        expect(m.airborne()).toBe(false);
        expect(m.feet()).toBeCloseTo(car.roof.top, 4);
      }
  });
  test("he does not keep the speed of the cable, and can be thrown up", () => {
    const { m } = ride(() => ({ x: 0, y: 5, z: -20 }));
    const z = m.position()[1];
    m.fling(H.leap);
    for (let i = 0; i < 30; i++) m.update(1 / 60, STILL);
    expect(m.feet()).toBeGreaterThan(6);
    expect(z - m.position()[1]).toBeLessThan(H.keep * 0.5);
  });
  test("has to charge again", () => {
    const { g } = ride(() => ({ x: 0, y: 1.5, z: -10 }));
    expect(g.start()).toBe(false);
    g.update(H.cooldown - 0.1);
    expect(g.start()).toBe(false);
    g.update(0.2);
    expect(g.charge()).toBe(1);
    expect(g.start()).toBe(true);
    g.reset();
    expect(g.start()).toBe(true);
  });
});
