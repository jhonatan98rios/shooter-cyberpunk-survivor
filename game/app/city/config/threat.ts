// Hordes and threat stars. See docs/bestiary.md for the reasoning behind the numbers.

export const HORDE = {
  time: 45, // s
  peak: { at: 30, rate: 1.5 }, // from this second of the horde on, spawning speeds up by this much...
  calmRate: 0.75, // ...and before it, it is slower, so a whole horde averages the star's rate
  perStar: 2, // hordes survived per star gained
  opening: 2, // enemies on their way as soon as the run starts
  backlog: 6, // spawns that may wait for a free place when the street is full; the rest are dropped
} as const;

// At the last star every horde survived multiplies what the new enemies have, without end: the player stops growing
// at the last level, so five stars always win in the long run.
export const ENDLESS = { health: 1.15, damage: 1.1 } as const;

// Who may be alive at the same time (game/places.ts). Star N brings tier N of config/enemies.ts ENEMIES.
export const PLACES = {
  newest: 3, // of the star's own tier
  second: 5, // of the tier before it; the weaker ones share the rest of maxAlive
} as const;

export type Star = {
  maxAlive: number; // enemies alive at the same time: nobody comes while there are this many
  mix: readonly [number, number, number, number, number]; // share of each tier (config/enemies.ts ENEMIES), adds up to 100
  perMinute: number; // spawns
  shooters: number; // enemies shooting at the same time
};

// One entry per star, 1 to 5.
export const STARS: readonly Star[] = [
  { maxAlive: 5, mix: [100, 0, 0, 0, 0], perMinute: 20, shooters: 2 },
  { maxAlive: 10, mix: [75, 25, 0, 0, 0], perMinute: 30, shooters: 3 },
  { maxAlive: 15, mix: [45, 35, 20, 0, 0], perMinute: 36, shooters: 4 },
  { maxAlive: 20, mix: [35, 30, 20, 15, 0], perMinute: 52, shooters: 6 },
  { maxAlive: 25, mix: [10, 15, 20, 25, 30], perMinute: 70, shooters: 8 },
];
