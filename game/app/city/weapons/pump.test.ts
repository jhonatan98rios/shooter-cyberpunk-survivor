import { expect, test } from "bun:test";
import { WEAPONS, type WeaponId } from "../config/weapons";
import { pumpAt, pumpOpens, pumpShuts } from "./pump";
import type { WeaponType } from "./types";

const pumped = (Object.keys(WEAPONS) as WeaponId[]).map((id) => WEAPONS[id] as WeaponType).filter((w) => w.pump);

test("the shotgun has a pump", () => {
  expect(pumped.map((w) => w.name)).toEqual(["Shotgun"]);
});

test("the pump goes all the way back and is home before the next shot", () => {
  for (const { pump, cooldown } of pumped) {
    const p = pump!;
    expect(pumpAt(p, 0)).toBe(0);
    expect(pumpAt(p, p.delay)).toBe(0);
    expect(pumpAt(p, pumpOpens(p))).toBeCloseTo(1, 5);
    expect(pumpAt(p, pumpShuts(p))).toBe(0);
    expect(pumpAt(p, Infinity)).toBe(0); // at rest
    expect(pumpShuts(p)).toBeLessThan(cooldown);
    expect(p.shell.life).toBeLessThan(cooldown); // there is only one shell
  }
});

test("the pump never jumps", () => {
  for (const { pump } of pumped)
    for (let t = 0; t < 1; t += 0.001) expect(Math.abs(pumpAt(pump!, t + 0.001) - pumpAt(pump!, t))).toBeLessThan(0.02);
});
