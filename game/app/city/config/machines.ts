import type { Explosion } from "../fx/explosions";
import { OFFICER } from "./enemies";

// The machines of the desert (docs/desert.md): the robot on tracks, the Urubus on their motorcycles and the boss. How they
// think: machines/*-brain.ts, how they look and shoot: machines/robots.ts, riders.ts, boss.ts.
// Units: metres, seconds, radians. Positions on them are in their own space: +Z is the front, +X the left.

export const ROBOT = {
  model: "/3D/desert/robot.glb", // art/desert/build_robots.py
  xp: 3,
  health: 150,
  weakMul: 2.5, // for a hit on its back
  body: [ // hitboxes: size and centre
    { size: [1.45, 0.9, 1.75], at: [0, 0.45, 0] },
    { size: [1, 0.45, 0.8], at: [0, 1.07, 0.05] },
  ],
  back: { size: [0.8, 0.55, 0.3], at: [0, 0.75, -0.85] },
  radius: 0.9, // for walls
  spawn: OFFICER.spawn,
  lost: 95, // m from the player: it comes again from near him, as hurt as it was

  // Driving
  speed: 3.4, // m/s
  accel: 5, // m/s²
  turnRate: 1.7, // rad/s, on the spot too
  hold: 17, // m: nearer than this with a clear view it stops closing in and goes around him
  around: 0.45, // of its speed while it does
  apart: 3, // m: they push each other away below this distance
  repath: 0.6, // s

  // The turret, only with a clear line to the player. They take turns with the enemies on foot (threat.ts shooters)
  sightEvery: 0.2,
  reach: 42,
  turnShare: 0.5, // of the shooters left by the drones, at most this share are robots (one at least)
  turret: 2.4, // rad/s
  gun: {
    muzzles: [[0.36, 0.24, 0.8], [-0.36, 0.24, 0.8]], // from the middle of the turret, they take turns
    aim: 0.9, // s its eye is bright before the first shot
    shots: 8,
    interval: 0.13,
    rest: [1.8, 3], // s after a burst
    damage: 4,
    hitChance: { base: 0.7, perMetre: 0.009, min: 0.2 }, // of a player who stands
    miss: 1.5, // m around him
  },
  tracer: { width: 0.02, color: [3, 1.1, 0.4], speed: 240, length: 5 },
  eye: { calm: [1.6, 0.05, 0.02], angry: [9, 0.5, 0.2] },
  explosion: { radius: 4.5, damage: 60, push: 9, player: { damage: 14, push: 5 } } satisfies Explosion,
} as const;
