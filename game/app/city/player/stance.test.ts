import { describe, expect, test } from "bun:test";
import { PLAYER } from "../config/player";
import { createStance } from "./stance";

const DT = 1 / 60;
const make = () => {
  const log: boolean[] = [];
  const s = createStance((on) => log.push(on));
  const run = (t: number, running = false) => {
    for (let i = 0; i < t / DT; i++) s.update(DT, running);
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
  test("reset stands him up at once", () => {
    const { s, run } = make();
    s.toggle();
    run(1);
    s.reset();
    expect(s.crouched()).toBe(false);
    expect(s.eyeHeight()).toBe(PLAYER.eyeHeight);
  });
});
