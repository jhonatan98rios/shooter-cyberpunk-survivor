import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { PLAYER } from "../config/player";
import { byAim, createLock, viewTo } from "./lock";

const E = PLAYER.eyes;
const EYE = { x: 0, y: 1.7, z: 0 };

describe("the view", () => {
  test("to a point is what the camera has when it looks at it", () => {
    for (const p of [[3, 0.5, -8], [-6, 9, 4], [0.1, 1.7, 20]]) {
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(EYE.x, EYE.y, EYE.z);
      const v = viewTo(EYE, { x: p[0], y: p[1], z: p[2] });
      camera.rotation.set(v.pitch, v.yaw, 0, "YXZ");
      const dir = camera.getWorldDirection(new THREE.Vector3());
      expect(dir.angleTo(new THREE.Vector3(...p).sub(camera.position))).toBeLessThan(1e-5);
    }
  });
});

describe("who is meant", () => {
  const dir = { x: 0, y: 0, z: -1 };
  const at = (x: number, z: number, range: number = E.range) => ({ points: [{ x, y: 1.7, z }], range });
  test("the closest to the crosshair comes first, however far", () => {
    const [near, far] = [at(1, -8), at(1, -30)];
    expect(byAim(EYE, dir, [near, far], E.angle)).toEqual([far, near]);
  });
  test("not who is too far, too far to the side, or behind", () => {
    expect(byAim(EYE, dir, [at(0, -E.range - 1), at(10, -10), at(0, 10)], E.angle)).toEqual([]);
    expect(byAim(EYE, dir, [at(0, -70, E.airRange)], E.angle)).toHaveLength(1);
  });
  test("any of the places on him counts", () => {
    const tall = { points: [{ x: 0, y: 30, z: -10 }, { x: 0, y: 1.7, z: -10 }], range: E.range };
    expect(byAim(EYE, dir, [tall], E.angle)).toEqual([tall]);
  });
});

describe("the turn", () => {
  test("ends on a target that moves, at any frame rate, the short way round", () => {
    for (const dt of [1 / 144, 1 / 60, 0.05]) {
      const lock = createLock();
      expect(lock.start()).toBe(true);
      let view = { yaw: Math.PI - 0.1, pitch: 0 };
      let t = 0;
      let to = view;
      while (lock.active()) {
        t += dt;
        to = { yaw: -Math.PI + 0.1 + t * 0.2, pitch: 0.2 };
        const next = lock.turn(dt, view, to);
        expect(Math.abs(next.yaw - view.yaw)).toBeLessThan(0.3);
        view = next;
      }
      expect(t).toBeLessThan(E.time + dt + 1e-9);
      expect(Math.cos(view.yaw - to.yaw)).toBeCloseTo(1, 6);
      expect(view.pitch).toBeCloseTo(0.2, 6);
      expect(lock.turn(dt, view, { yaw: 0, pitch: 0 })).toEqual(view); // it lets go
    }
  });
  test("has to charge again", () => {
    const lock = createLock();
    lock.start();
    lock.stop();
    lock.update(E.cooldown - 0.1);
    expect(lock.start()).toBe(false);
    lock.update(0.2);
    expect(lock.charge()).toBe(1);
    expect(lock.start()).toBe(true);
    lock.reset();
    expect(lock.start()).toBe(true);
  });
});
