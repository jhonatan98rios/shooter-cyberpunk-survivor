import type { Explosion } from "../fx/explosions";

// The combat drones (air/drone-pilot.ts flies one, air/drones.ts draws them): weak, and in groups.
// Units: metres, seconds, radians. A first guess, to tune by playing.

export const DRONES = {
  model: "/3D/drone.glb", // art/drone/build_drone.py
  xp: 5,
  health: 60,
  hitbox: [1.15, 0.5, 1.15], // bigger than it is: it is small and moves
  radius: 0.7, // for walls

  // When they come (game/director.ts)
  fromStar: 3,
  first: 6, // s after that star
  every: [25, 35], // s between two groups, random between
  group: [2, 3],
  maxAlive: 4, // they come on top of the star's limit of enemies

  // Flying
  height: [4, 7], // each keeps its own
  start: 16, // m high, where it appears
  overRoof: 0.8, // m it keeps above a roof
  maxLift: 8, // m higher than usual, to look over a house
  around: [8, 14], // m from the player, each its own
  orbit: 0.35, // rad/s around him
  cruise: 11, // m/s
  accel: 14, // m/s²
  climb: 5, // m/s
  apart: 3.5, // m: they push each other away below this distance
  nodeRadius: 6, // m: a junction on its way counts as reached
  turnRate: 5, // rad/s
  tilt: { perSpeed: 0.035, max: 0.45, rate: 6 }, // rad per m/s; 1/s
  bob: { size: 0.18, rate: 2.2 }, // m, rad/s
  lost: 85, // m from the player: it comes again from near him, as hurt as it was

  // Attack, only with a clear line. They take turns with the enemies on foot (threat.ts shooters).
  sightEvery: 0.2,
  reach: 26,
  turnShare: 0.5, // of the shooters of the star, at most this share are drones
  gun: {
    muzzle: [0, -0.16, 0.42],
    aim: 0.8, // s its light is red before the first shot
    shots: 4,
    interval: 0.14,
    rest: [2.2, 3.8], // s after a burst
    damage: 4,
    hitChance: 0.5, // standing; a runner is hit less (EVASION_MAX in config/enemies.ts)
    miss: 1.4, // m around him
  },
  tracer: { width: 0.016, color: [3, 0.5, 1.6], speed: 240, length: 4 },
  light: { calm: [0.1, 1.6, 2], angry: [3, 0.15, 0.15], hacked: [0.2, 3, 0.3] },
  rotor: 45, // rad/s
  buzz: { every: 0.09, gain: 0.05, near: 5, far: 45 }, // of the nearest one: loudest within `near` m, silent past `far`

  // Shot down
  fall: { gravity: 11, spin: 9, drag: 0.5, ground: 0.25 }, // m/s², rad/s, 1/s of its speed lost, m above the ground where it breaks
  explosion: { radius: 4, damage: 70, push: 9, player: { damage: 10, push: 4 } } satisfies Explosion,

  // Hacked (config/hacks.ts): an ally, or throwing itself at somebody
  foes: 32, // m it finds an enemy in
  ally: { aim: 0.15, rest: [0.25, 0.4], damage: 20, hitChance: 0.85, around: [5, 8] },
  dive: { speed: 20, accel: 60, hit: 0.9, maxTime: 4 }, // m/s, m/s²; hit: m from the enemy; s until it blows up anyway
  diveExplosion: { radius: 5, damage: 130, push: 11, player: { damage: 10, push: 4 } } satisfies Explosion,
} as const;
