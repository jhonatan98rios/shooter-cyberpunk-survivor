// How the player grows. Every level adds the same step to each attribute (player/stats.ts turns a level into numbers);
// level 1 is exactly PLAYER and the weapon's own numbers.

export const LEVELING = {
  maxLevel: 30,
  perLevel: {
    damage: 0.08, // share of the base damage added
    shotInterval: 0.97, // multiplies the time between shots
    reloadTime: 0.97, // multiplies the reload time
    magSize: 1 / 12, // share of the magazine added, whole rounds only: one per level for the pistol
    maxHp: 8,
    armor: 0.02, // share of the incoming damage removed
    move: 0.015, // share of the base speed added
  },
  limits: {
    shotInterval: 0.47, // never below this share of the weapon's own time
    armor: 0.4,
    move: 0.25, // at most this share added
  },
} as const;

// XP to go from level N to the next: first + step * (N - 1).
export const XP = {
  first: 6,
  step: 4,
  levelUpHeal: 0.3, // share of the new maximum health given back on a level-up
  bannerTime: 3, // s the level-up message stays on screen
} as const;
