import { describe, expect, test } from "bun:test";
import { UPGRADES } from "../config/economy";
import { PLAYER } from "../config/player";
import { LEVELING } from "../config/progression";
import { WEAPONS } from "../config/weapons";
import { NO_IMPLANTS, statsAt, weaponAt } from "./stats";

describe("statsAt", () => {
  test("level 1 is the base player, and every weapon as it is in the config", () => {
    for (const w of Object.values(WEAPONS)) expect(weaponAt(w, statsAt(1))).toEqual({ damage: w.damage, reloadTime: w.reloadTime });
    expect(statsAt(1)).toEqual({ damage: 1, reloadTime: 1, maxHp: PLAYER.hp, armor: 0, moveScale: 1 });
  });
  test("no attribute ever gets worse, up to the last level", () => {
    for (let l = 2; l <= LEVELING.maxLevel; l++) {
      const [a, b] = [statsAt(l - 1), statsAt(l)];
      for (const k of ["damage", "maxHp"] as const) expect(b[k]).toBeGreaterThan(a[k]);
      for (const k of ["armor", "moveScale"] as const) expect(b[k]).toBeGreaterThanOrEqual(a[k]);
      expect(b.reloadTime).toBeLessThan(a.reloadTime);
    }
  });
  test("each health card adds a tenth of the level's maximum health, in whole points, and nothing else", () => {
    expect(statsAt(1, 1)).toEqual({ ...statsAt(1), maxHp: PLAYER.hp * 1.1 });
    expect(statsAt(1, 3).maxHp).toBe(PLAYER.hp * 1.3);
    for (let l = 1; l <= LEVELING.maxLevel; l++) expect(Number.isInteger(statsAt(l, l).maxHp)).toBe(true);
  });
  test("at the last level every weapon does twice the damage and reloads in half the time", () => {
    for (const w of Object.values(WEAPONS)) expect(weaponAt(w, statsAt(LEVELING.maxLevel))).toEqual({ damage: w.damage * 2, reloadTime: w.reloadTime / 2 });
  });
  test("the limits hold at the last level", () => {
    const s = statsAt(LEVELING.maxLevel);
    expect(s.armor).toBe(LEVELING.limits.armor);
    expect(s.moveScale).toBe(1 + LEVELING.limits.move);
  });
});

describe("the passive implants", () => {
  const armor = UPGRADES.armor.levels.at(-1)!.value;
  const bite = UPGRADES.bite.levels.at(-1)!.value;
  const heart = UPGRADES.heart.levels.at(-1)!.value;
  const hands = UPGRADES.hands.levels.at(-1)!.value;
  test("each changes only its own number", () => {
    const base = statsAt(1);
    expect(statsAt(1, 0, NO_IMPLANTS)).toEqual(base);
    expect(statsAt(1, 0, { ...NO_IMPLANTS, armor })).toEqual({ ...base, armor });
    expect(statsAt(1, 0, { ...NO_IMPLANTS, hands })).toEqual({ ...base, reloadTime: 1 / hands });
    expect(statsAt(1, 0, { ...NO_IMPLANTS, bite })).toEqual({ ...base, damage: bite });
    expect(statsAt(1, 0, { ...NO_IMPLANTS, heart })).toEqual({ ...base, maxHp: PLAYER.hp * heart });
  });
  test("they multiply with the levels, and never stop all the damage", () => {
    const last = statsAt(LEVELING.maxLevel, 0, { bite, heart, armor, hands });
    expect(last.damage).toBeCloseTo(LEVELING.atMaxLevel.damage * bite);
    expect(last.maxHp).toBe(Math.round(statsAt(LEVELING.maxLevel).maxHp * heart));
    expect(last.armor).toBeCloseTo(0.52);
    expect(last.reloadTime).toBeCloseTo(1 / (LEVELING.atMaxLevel.reloadSpeed * hands));
  });
});
