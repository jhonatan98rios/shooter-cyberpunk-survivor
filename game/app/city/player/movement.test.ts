import { describe, expect, test } from "bun:test";
import * as THREE from "three";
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
