// The clouds of sand on maps with sand (fx/dust.ts). Units: metres, seconds.

export type DustTrail = {
  every: number; // m covered between two clouds
  size: number; // m, radius of a cloud at its largest
  life: readonly [number, number]; // s, random between
  opacity: number;
  follow: number; // share of the speed of who raised it that the cloud has at first
  from: number; // m/s: slower than this it raises none
};

export const DUST = {
  cards: { full: 170, simple: 70 }, // at the same time
  tint: [0.46, 0.25, 0.145], // linear
  wind: 1.7, // m/s, away from the city
  walker: { every: 0.75, size: 0.62, life: [0.7, 1.2], opacity: 0.34, follow: 0.25, from: 1.5 }, // everybody on foot
  player: { every: 0.6, size: 0.85, life: [0.7, 1.3], opacity: 0.5, follow: 0.85, from: 1.5 }, // ahead of him, where he sees it
  ahead: 1.2, // m
  car: { every: 1.1, size: 2.3, life: [1.3, 2.4], opacity: 0.5, follow: 0.25, from: 2.5 }, // each of the rear wheels
  robot: { every: 0.9, size: 1, life: [0.9, 1.6], opacity: 0.4, follow: 0.25, from: 0.8 },
  bike: { every: 1.6, size: 1.5, life: [1, 2], opacity: 0.5, follow: 0.25, from: 3 },
  boss: { every: 1.3, size: 5, life: [1.8, 3.4], opacity: 0.6, follow: 0.25, from: 0.7 }, // each track
  landing: { clouds: 9, size: 1.3, speed: 3.2, fullSpeed: 12 }, // a ring around his feet; m/s he lands at for all of them
  far: 130, // m from the player: nobody sees it from there
} as const;
