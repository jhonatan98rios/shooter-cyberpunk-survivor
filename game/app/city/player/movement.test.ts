import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { Car } from "../cars/car";
import { PANAMERA, POLICE_CAR, POLICE_RANGER } from "../config/cars";
import { PLAYER } from "../config/player";
import { createMovement } from "./movement";

const DT = 0.05; // the longest step movement takes
const WALK = DT * PLAYER.walkSpeed;

const make = (yaw = 0) => {
  const camera = new THREE.PerspectiveCamera();
  const m = createMovement(camera, []);
  m.enter(0, 0, yaw);
  return { m, camera };
};

describe("Movement", () => {
  test("forward walks along the view (yaw 0 looks down -Z)", () => {
    const { m } = make();
    m.update(DT, { forward: 1, strafe: 0, run: false });
    const [x, z] = m.position();
    expect(x).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(-WALK, 6);
  });
  test("strafe right goes +X at yaw 0", () => {
    const { m } = make();
    m.update(DT, { forward: 0, strafe: 1, run: false });
    expect(m.position()[0]).toBeCloseTo(WALK, 6);
  });
  test("a half-pushed stick walks at half speed", () => {
    const { m } = make();
    m.update(DT, { forward: 0.5, strafe: 0, run: false });
    expect(m.position()[1]).toBeCloseTo(-WALK / 2, 6);
  });
  test("diagonal keys are not faster than straight ones", () => {
    const { m } = make();
    m.update(DT, { forward: 1, strafe: 1, run: false });
    expect(Math.hypot(...m.position())).toBeCloseTo(WALK, 6);
  });
  test("follows the yaw and ignores the pitch", () => {
    const { m, camera } = make(Math.PI / 2); // looking down -X
    camera.rotation.x = -0.8; // looking down at the street
    m.update(DT, { forward: 1, strafe: 0, run: true });
    const [x, z] = m.position();
    expect(x).toBeCloseTo(-DT * PLAYER.runSpeed, 6);
    expect(z).toBeCloseTo(0, 6);
    expect(camera.position.y).toBe(PLAYER.eyeHeight);
  });
  test("speed() is what was really covered: it settles at the running speed and drops to 0 at a stop", () => {
    const { m } = make();
    const run = (forward: number) => {
      for (let i = 0; i < 60; i++) m.update(DT, { forward, strafe: 0, run: true });
    };
    run(1);
    expect(m.speed()).toBeCloseTo(PLAYER.runSpeed, 3);
    run(0);
    expect(m.speed()).toBeCloseTo(0, 3);
  });
  test("a shove slides him, fades out, and a new start forgets it", () => {
    const { m } = make();
    const still = { forward: 0, strafe: 0, run: false };
    m.shove(9, 0);
    for (let i = 0; i < 80; i++) m.update(DT, still);
    const [x, z] = m.position();
    expect(x).toBeGreaterThan(2.8);
    expect(x).toBeLessThan(3.01);
    expect(z).toBe(0);
    m.shove(9, 0);
    m.enter(0, 0, 0);
    m.update(DT, still);
    expect(m.position()).toEqual([0, 0]);
  });
});

describe("Movement with the super jump", () => {
  const J = PLAYER.jump;
  // A car standing across his way, 4 to 9 m ahead: walked into or jumped over
  const setup = (type = PANAMERA) => {
    const car = new Car(type, { x: 0, z: -6.5, yaw: 0 });
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, [], undefined, (p, r, reach) => car.hullTop > reach && car.pushOut(p, r), undefined, (p, reach) => car.topAt(p, reach) ?? 0);
    m.enter(0, 0, 0);
    const go = (s: number, intent: { forward: number; run: boolean }, until = () => false) => {
      for (let t = 0; t < s && !until(); t += 1 / 60) m.update(1 / 60, { strafe: 0, ...intent });
    };
    return { car, camera, m, go };
  };
  const RUN = { forward: 1, run: true };
  const WALKING = { forward: 1, run: false };
  const STILL = { forward: 0, run: false };

  test("a car stops him on foot", () => {
    const { m, go } = setup();
    go(3, RUN);
    expect(m.position()[1]).toBeGreaterThan(-4.01 + PLAYER.radius);
  });
  for (const type of [PANAMERA, POLICE_CAR, POLICE_RANGER]) {
    test(`he clears a ${type.model.split("/").pop()} running, without being pushed aside`, () => {
      const { m, go } = setup(type);
      go(0.3, RUN);
      expect(m.jump()).toBe(true);
      go(2, RUN, () => !m.airborne());
      const [x, z] = m.position();
      expect(x).toBeCloseTo(0, 6);
      expect(z).toBeLessThan(-6.5 - type.half.z);
      expect(m.feet()).toBe(0);
    });
  }
  test("a walk is enough from beside it", () => {
    const { m, go } = setup();
    go(2, WALKING);
    m.jump();
    go(2, WALKING, () => !m.airborne());
    expect(m.position()[1]).toBeLessThan(-9);
  });
  test("he can stand on the roof, walk off it, and falls when the car drives away", () => {
    for (const leave of [true, false]) {
      const { car, camera, m, go } = setup();
      go(2, WALKING);
      m.jump();
      go(1.2, WALKING, () => m.position()[1] < -6);
      go(2, STILL, () => !m.airborne());
      go(0.5, STILL);
      expect(m.feet()).toBeGreaterThanOrEqual(car.hullTop);
      expect(camera.position.y).toBeCloseTo(m.feet() + PLAYER.eyeHeight);
      if (leave) car.x += 30;
      go(2, leave ? STILL : RUN);
      expect(m.feet()).toBe(0);
    }
  });
  test("walls stop him at any height, and he cannot turn round in the air", () => {
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, [{ x0: -5, x1: 5, z0: -5, z1: -4.4 }]);
    m.enter(0, 0, 0);
    m.jump();
    for (let i = 0; i < 90; i++) {
      m.update(1 / 60, { forward: 1, strafe: 0, run: true });
      expect(m.position()[1]).toBeGreaterThan(-4.4);
    }
    m.enter(0, 20, 0);
    m.update(1 / 60, { forward: 1, strafe: 0, run: true });
    m.jump();
    m.update(1 / 60, { forward: 1, strafe: 0, run: true });
    const before = m.position()[1];
    m.update(1 / 60, { forward: -1, strafe: 0, run: true });
    expect(m.position()[1]).toBeLessThan(before); // still going ahead
  });
  test("a new start puts him on the street", () => {
    const { m, camera } = setup();
    m.jump();
    m.update(0.05, { forward: 0, strafe: 0, run: false });
    expect(camera.position.y).toBeGreaterThan(PLAYER.eyeHeight);
    m.enter(0, 0, 0);
    expect([camera.position.y, m.airborne()]).toEqual([PLAYER.eyeHeight, false]);
    expect(J.height).toBeGreaterThan(POLICE_RANGER.hitbox[1].y + 1); // over the highest car
  });
});
