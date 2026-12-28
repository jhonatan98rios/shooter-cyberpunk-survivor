// How the player grows. Every level adds the same step to each attribute (player/stats.ts turns a level into numbers);
// level 1 is exactly PLAYER and the weapon's own numbers. On top of that he picks one card per level (UPGRADES).

export const LEVELING = {
  maxLevel: 50,
  // What he does with a weapon, as a multiple of level 1, reached in equal steps at the last level. The magazine and the
  // rate of fire belong to the weapon: no level changes them.
  atMaxLevel: { damage: 2, reloadSpeed: 2 },
  perLevel: {
    maxHp: 8,
    armor: 0.02, // share of the incoming damage removed
    move: 0.015, // share of the base speed added
  },
  heal: 0.5, // share of his maximum health a level gives back
  limits: {
    armor: 0.4,
    move: 0.25, // at most this share added
  },
} as const;

// XP to go from level N to the next: first + step * (N - 1).
export const XP = {
  first: 8,
  step: 8,
} as const;

// The cards of a level-up (game/upgrades.ts).
export const UPGRADES = {
  health: 0.1, // share of the level's maximum health added by each health card
  drawRatio: 0.5, // chance of a weapon to be on offer / chance of the one before it in the queue (game/draw.ts)
  guard: 400, // ms the cards ignore clicks after the menu opens
} as const;
