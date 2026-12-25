import type { Explosion } from "../fx/explosions";

// Every explosion in the game: what sets it off picks one of these. Units: metres, seconds.
// damage and push (m/s; he slides about a third of that in metres) are at the centre and fall to 30% at the edge of the radius.

export const EXPLOSIONS = {
  // A car out of health. `damage` also hurts other cars; on the player it counts on foot, inside the car he dies.
  car: { radius: 8, damage: 250, push: 15, player: { damage: 120, push: 9 } },
  // The two launchers. The player's level raises their damage.
  grenade: { radius: 4.5, damage: 130, push: 11, player: { damage: 0, push: 4 } },
  missile: { radius: 7, damage: 960, push: 15, player: { damage: 0, push: 6 } },
} as const satisfies Record<string, Explosion>;

// How all of them look: a glow that grows to the radius while it fades, a light and sparks.
export const EXPLOSION_FX = {
  count: 8, // glows at the same time
  time: 0.45,
  color: [5, 2.2, 0.7],
  light: 900,
  lightTime: 0.25,
  sparks: 4, // bursts
} as const;

export const EXPLOSION_DEATH_DELAY = 1.5; // s the world goes on after one kills the player, before the death screen
