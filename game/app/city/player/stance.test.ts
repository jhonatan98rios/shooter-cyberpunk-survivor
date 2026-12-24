import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { PANAMERA } from "../config/cars";
import { PLAYER } from "../config/player";
import { createCover } from "../cover/probe";
import { createStance } from "./stance";

const DT = 1 / 60;
// The player is at the origin; the side of the car is 0.6 m ahead of him, towards +X.
const car = new Car(PANAMERA, { x: 0.6 + PANAMERA.half.x, z: 0, yaw: 0 });
const look = (yaw: number, pitch = 0) => ({ x: 0, z: 0, dir: { x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(yaw) * Math.cos(pitch) } });
const AT_CAR = look(0);
const AWAY = look(Math.PI);

const make = () => {
  const log: boolean[] = [];
  const s = createStance(createCover({ cars: [car] }), (on) => log.push(on));
  const run = (t: number, running = false, view = AWAY) => {
    for (let i = 0; i < t / DT; i++) s.update(DT, running, view);
  };
  return { s, log, run };
};

describe("createStance", () => {
  test("toggles, and the eye moves smoothly to the new height", () => {
    const { s, log, run } = make();
    s.toggle();
    run(DT);
    expect(s.eyeHeight()).toBeLessThan(PLAYER.eyeHeight);
    expect(s.eyeHeight()).toBeGreaterThan(PLAYER.crouch.eyeHeight);
    run(1);
    expect(s.eyeHeight()).toBe(PLAYER.crouch.eyeHeight);
    s.toggle();
    run(1);
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
    expect(log).toEqual([true, false]);
  });
  test("starting to run gets him up; crouching with the key already held stays", () => {
    const { s, run } = make();
    s.toggle();
    run(0.1);
    run(DT, true);
    expect(s.crouched()).toBe(false);
    s.toggle();
    run(0.5, true);
    expect(s.crouched()).toBe(true);
  });
  test("aiming at a car right in front gets him up until he lets go, wherever he turns", () => {
    const { s, log, run } = make();
    s.toggle();
    run(1, false, AT_CAR);
    expect(s.eyeHeight()).toBe(PLAYER.crouch.eyeHeight); // not without aiming
    s.aim(true);
    run(1, false, AT_CAR);
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
    expect(s.crouched()).toBe(true);
    run(1, false, AWAY);
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
    s.aim(false);
    run(1, false, AT_CAR);
    expect(s.eyeHeight()).toBe(PLAYER.crouch.eyeHeight);
    expect(log).toEqual([true]);
  });
  test("aiming where there is no car, or high above it, keeps him down", () => {
    const { s, run } = make();
    s.toggle();
    s.aim(true);
    run(1, false, AWAY);
    expect(s.eyeHeight()).toBe(PLAYER.crouch.eyeHeight);
    run(1, false, look(0, 1));
    expect(s.eyeHeight()).toBe(PLAYER.crouch.eyeHeight);
    run(1, false, AT_CAR); // he turns to it while aiming
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
  });
  test("reset stands him up at once", () => {
    const { s, run } = make();
    s.toggle();
    run(1);
    s.reset();
    expect(s.crouched()).toBe(false);
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
  });
});
