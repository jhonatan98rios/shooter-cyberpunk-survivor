import type { CarType } from "./cars";
import { URUBU } from "./machines";

// The motorcycles the Urubus leave behind when they are shot, and the player on one. It is the very same one they ride:
// machines/bikes.ts draws it out of their model. Units: metres, seconds, radians.

export const BIKE: CarType = {
  half: { x: 0.42, z: 1.07 },
  hitbox: [{ size: [0.7, 1, 2.1], y: 0.6, z: 0 }],
  engine: { y: 0.5, z: 0.1 },
  health: 300, // the player starts with 150 and is hit by the same shots
  mass: 260,
  inertia: 600, // more than it would have: a knock does not turn it round and round
  wheelbase: URUBU.axles,
  wheelRadius: 0.33,
  accel: 15,
  brake: 24,
  coast: 3,
  maxSpeed: 29, // ~105 km/h: an Urubu charges at 75
  reverseSpeed: 3,
  steer: { max: 0.5, atSpeed: 0.06, rate: 8 },
  scrapeTurn: 4,
  grip: { road: 9, handbrake: 1.8 },
  explosion: URUBU.explosion,
  bike: {
    gravity: URUBU.gravity,
    leanRate: 7, // 1/s
    fallRate: 5,
    crashShare: 0.4, // of what a crash costs a car: it throws him off before it blows up
    fall: { from: 9, damage: 0.09, most: 45, keep: 0.6, up: 3 }, // m/s he crashes at (32 km/h); health per (m/s)², at most; share of his speed he flies on with; m/s
  },
};

export const LOOSE_BIKES = {
  most: 4, // at the same time: the oldest one out of sight goes
  hidden: 90, // m: from there on nobody misses it
  skid: 1.6, // rad/s it turns while it slides
  rider: "/3D/desert/player_rider.glb", // art/desert/player_rider.py: he sits as an Urubu does
  coat: { full: 20, flutter: 0.12, rate: 13 }, // m/s the tails fly highest at; share they beat by; rad/s
} as const;
