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

export const URUBU = {
  models: ["/3D/desert/urubu_01.glb", "/3D/desert/urubu_02.glb"], // art/desert/ride.py
  middle: -0.41, // m: the model stands on its rider, here the middle between the wheels counts
  axles: 1.4, // m between the wheels
  xp: 6,
  health: 170,
  headMul: 2,
  body: { size: [0.9, 1.35, 2.2], at: [0, 0.75, 0] },
  head: { radius: 0.24, at: [0, 1.58, -0.06] },
  radius: 0.7,
  spawn: { ...OFFICER.spawn, dist: 80, maxDist: 230, maxPath: 340 },
  lost: 170,

  // Riding. It never stops: it comes at him, goes past and turns around far behind him
  cruise: 15, // m/s
  accel: 11,
  brake: 20,
  turnRate: 1.4, // rad/s at any speed
  wide: 26, // m: nearer than this and not in front of it, it rides on and turns around later
  charge: { from: 65, within: 0.45, speed: 21, turnRate: 0.75, lead: 0.7 }, // m; rad off its nose; m/s; rad/s: whoever steps aside late enough is missed; share of his own movement it aims ahead of him
  past: [1.1, 2.2], // s straight on after a charge
  feelers: 13, // m it looks ahead for walls
  apart: 4,
  repath: 0.5,
  lean: 0.55, // rad at most
  gravity: 16, // m/s²: it leaves the ground over a crest
  hit: { reach: 1.35, height: 1.6, damage: 22, push: 12, again: 1 }, // m from its middle; m his feet may be over the ground; health; m/s; s before the same one hits him again
  crash: 0.35, // of its speed left after it hits a wall
  fall: { drag: 1.3, time: 1.1 }, // 1/s; s from its death to the blast
  explosion: { radius: 5, damage: 90, push: 11, player: { damage: 18, push: 6 } } satisfies Explosion,
  engine: { every: 0.07, gain: 0.1, near: 8, far: 90 },
} as const;
