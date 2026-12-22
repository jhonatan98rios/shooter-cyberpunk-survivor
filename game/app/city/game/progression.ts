import { LEVELING, XP } from "../config/progression";

// XP and levels of one run. Kills give XP, enough XP gives a level, and the caller applies it to the player.
// Pure, so it is unit tested. Numbers are in config/progression.ts.

export type Progress = { level: number; xp: number; xpNext: number }; // xp counts from the start of the level; xpNext 0 at the last one

export const xpToNext = (level: number) => (level >= LEVELING.maxLevel ? 0 : XP.first + XP.step * (level - 1));

export type Progression = {
  get: () => Progress;
  add: (xp: number) => number; // returns how many levels it gave
  reset: () => void;
};

export function createProgression(): Progression {
  let level = 1;
  let xp = 0;
  return {
    get: () => ({ level, xp, xpNext: xpToNext(level) }),
    add(amount) {
      const before = level;
      xp += amount;
      for (let need = xpToNext(level); need > 0 && xp >= need; need = xpToNext(level)) {
        xp -= need;
        level++;
      }
      if (level >= LEVELING.maxLevel) xp = 0;
      return level - before;
    },
    reset() {
      level = 1;
      xp = 0;
    },
  };
}
