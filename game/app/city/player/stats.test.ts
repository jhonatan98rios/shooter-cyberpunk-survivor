import { describe, expect, test } from "bun:test";
import { PLAYER } from "../config/player";
import { LEVELING } from "../config/progression";
import { PISTOL, WEAPONS } from "../config/weapons";
import { statsAt, weaponAt } from "./stats";

describe("statsAt", () => {
  test("level 1 is the base player, and every weapon as it is in the config", () => {
    for (const w of Object.values(WEAPONS)) expect(weaponAt(w, statsAt(1))).toEqual({ damage: w.damage, shotInterval: w.cooldown, reloadTime: w.reloadTime, magSize: w.magSize });
    expect(statsAt(1)).toEqual({ damage: 1, shotInterval: 1, reloadTime: 1, magSize: 1, maxHp: PLAYER.hp, armor: 0, moveScale: 1 });
  });
  test("no attribute ever gets worse, up to the last level", () => {
    for (let l = 2; l <= LEVELING.maxLevel; l++) {
      const [a, b] = [statsAt(l - 1), statsAt(l)];
      for (const k of ["damage", "magSize", "maxHp"] as const) expect(b[k]).toBeGreaterThan(a[k]);
      for (const k of ["armor", "moveScale"] as const) expect(b[k]).toBeGreaterThanOrEqual(a[k]);
      for (const k of ["shotInterval", "reloadTime"] as const) expect(b[k]).toBeLessThanOrEqual(a[k]);
    }
  });
  test("each health card adds a fifth of the level's maximum health, in whole points, and nothing else", () => {
    expect(statsAt(1, 1)).toEqual({ ...statsAt(1), maxHp: PLAYER.hp * 1.2 });
    expect(statsAt(1, 3).maxHp).toBe(PLAYER.hp * 1.6);
    for (let l = 1; l <= LEVELING.maxLevel; l++) expect(Number.isInteger(statsAt(l, l).maxHp)).toBe(true);
  });
  test("the pistol gains one round per level", () => {
    for (let l = 1; l <= LEVELING.maxLevel; l++) expect(weaponAt(PISTOL, statsAt(l)).magSize).toBe(PISTOL.magSize + l - 1);
  });
  test("the limits hold at the last level", () => {
    const s = statsAt(LEVELING.maxLevel);
    expect(s.shotInterval).toBe(LEVELING.limits.shotInterval);
    expect(s.armor).toBe(LEVELING.limits.armor);
    expect(s.moveScale).toBe(1 + LEVELING.limits.move);
  });
});
