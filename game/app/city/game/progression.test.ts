import { describe, expect, test } from "bun:test";
import { LEVELING, XP } from "../config/progression";
import { createProgression, xpToNext } from "./progression";

describe("progression", () => {
  test("starts at level 1 with nothing", () => {
    expect(createProgression().get()).toEqual({ level: 1, xp: 0, xpNext: XP.first });
  });
  test("a level comes exactly at its cost, and the rest carries over", () => {
    const p = createProgression();
    expect(p.add(XP.first - 1)).toBe(0);
    expect(p.add(3)).toBe(1);
    expect(p.get()).toEqual({ level: 2, xp: 2, xpNext: XP.first + XP.step });
  });
  test("one big kill can give several levels", () => {
    const p = createProgression();
    expect(p.add(xpToNext(1) + xpToNext(2) + xpToNext(3))).toBe(3);
    expect(p.get()).toEqual({ level: 4, xp: 0, xpNext: xpToNext(4) });
  });
  test("stops at the last level", () => {
    const p = createProgression();
    p.add(1e6);
    expect(p.get()).toEqual({ level: LEVELING.maxLevel, xp: 0, xpNext: 0 });
    expect(p.add(500)).toBe(0);
  });
  test("reset starts over", () => {
    const p = createProgression();
    p.add(100);
    p.reset();
    expect(p.get().level).toBe(1);
  });
});
