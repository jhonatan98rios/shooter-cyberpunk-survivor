// Hordes and threat stars. See docs/bestiary.md for the reasoning behind the numbers.

export const HORDE = {
  time: 30, // s
  peak: { at: 20, rate: 1.5 }, // from this second of the horde on, spawning speeds up by this much...
  calmRate: 0.75, // ...and before it, it is slower, so a whole horde averages the star's rate
  perStar: 4, // hordes survived per star gained
  opening: 2, // enemies on their way as soon as the run starts
} as const;

// At the last star every horde survived multiplies what the new enemies have, without end: the player stops growing
// at the last level, so five stars always win in the long run.
export const ENDLESS = { health: 1.15, damage: 1.1 } as const;

// He wins the map once he has survived this many hordes at the last star. The run may go on.
export const WIN = { hordes: 4 } as const;

// Who may be alive at the same time (game/places.ts). Star N brings tier N of the map (config/enemies.ts Foes).
export const PLACES = {
  newest: 3, // of the star's own tier
  second: 5, // of the tier before it; the weaker ones share the rest of maxAlive
} as const;

export type Star = {
  maxAlive: number; // enemies alive at the same time: nobody comes while there are this many
  perMinute: number; // spawns, while there is a free place
  shooters: number; // enemies shooting at the same time
};

// One entry per star, 1 to 5. The numbers of the first map.
export const STARS: readonly Star[] = [
  { maxAlive: 5, perMinute: 20, shooters: 2 },
  { maxAlive: 10, perMinute: 30, shooters: 3 },
  { maxAlive: 15, perMinute: 36, shooters: 4 },
  { maxAlive: 20, perMinute: 52, shooters: 6 },
  { maxAlive: 25, perMinute: 70, shooters: 8 },
];

// The maps after it begin where the third star of the one before ends, so whoever has just won one is stuck in the next until
// he has bought more. No map goes past 25 alive: the graphics are made for that many.
export const SUBURB_STARS: readonly Star[] = [
  { maxAlive: 15, perMinute: 42, shooters: 5 },
  { maxAlive: 17, perMinute: 48, shooters: 6 },
  { maxAlive: 20, perMinute: 54, shooters: 7 },
  { maxAlive: 22, perMinute: 62, shooters: 8 },
  { maxAlive: 25, perMinute: 72, shooters: 9 },
];
// Few and tough until the gangsters come: one machine is worth four of them. maxAlive: all the places of the star (DESERT_FOES)
export const DESERT_STARS: readonly Star[] = [
  { maxAlive: 10, perMinute: 14, shooters: 8 },
  { maxAlive: 13, perMinute: 22, shooters: 9 },
  { maxAlive: 13, perMinute: 30, shooters: 10 },
  { maxAlive: 21, perMinute: 70, shooters: 11 },
  { maxAlive: 25, perMinute: 84, shooters: 12 },
];
