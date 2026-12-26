import { describe, expect, test } from "bun:test";
import { PLAYER } from "../config/player";
import { createJump } from "./jump";

const { height, gravity, step } = PLAYER.jump;

// Until he lands. floor: what is under him after `t` s
function fly(dt: number, floor: (t: number) => number = () => 0) {
  const jump = createJump();
  jump.start();
  let top = 0;
  let t = 0;
  let speed = 0;
  while (jump.airborne() && t < 5) {
    speed = jump.update(dt, floor(t));
    t += dt;
    top = Math.max(top, jump.feet());
  }
  return { jump, top, t, speed };
}

describe("the super jump", () => {
  test("reaches the same height at any frame rate and comes down as fast as it went up", () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.05]) {
      const { top, t, speed, jump } = fly(dt);
      expect(Math.abs(top - height)).toBeLessThan(0.05);
      expect(Math.abs(t - 2 * Math.sqrt((2 * height) / gravity))).toBeLessThan(dt + 0.001);
      expect(Math.abs(speed - Math.sqrt(2 * gravity * height))).toBeLessThan(gravity * dt + 0.001);
      expect(jump.feet()).toBe(0);
    }
  });
  test("no second jump in the air, and again once he is down", () => {
    const jump = createJump();
    expect(jump.start()).toBe(true);
    jump.update(0.1, 0);
    expect(jump.start()).toBe(false);
    for (let i = 0; i < 60; i++) jump.update(0.05, 0);
    expect(jump.start()).toBe(true);
  });
  test("he lands on a roof, and falls when it goes away", () => {
    const { jump } = fly(1 / 60, (t) => (t > 0.5 ? 1.4 : 0));
    expect(jump.feet()).toBe(1.4);
    expect(jump.reach()).toBeCloseTo(1.4 + step);
    expect(jump.update(1 / 60, 1.4)).toBe(0);
    expect(jump.airborne()).toBe(false);
    jump.update(1 / 60, 0);
    expect(jump.airborne()).toBe(true);
    for (let i = 0; i < 60; i++) jump.update(1 / 60, 0);
    expect([jump.feet(), jump.airborne()]).toEqual([0, false]);
  });
});
