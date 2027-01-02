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
  spawn: { ...OFFICER.spawn, maxDist: 110 }, // nearer than lost, or it would come again at once
  lost: 130, // m from the player: it comes again from near him, as hurt as it was
  lostEvery: 5, // s between two times, when there is no place near enough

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
  spawn: { ...OFFICER.spawn, dist: 80, maxDist: 160, maxPath: 340 },
  lost: 200,
  lostEvery: 5,
  stuck: 8, // s it does not get on, out of his sight: it comes again too

  // Riding. It never stops: it comes at him, goes past and turns around far behind him
  cruise: 15, // m/s
  accel: 11,
  brake: 20,
  turnRate: 1.4, // rad/s at any speed
  wide: 26, // m: nearer than this and not in front of it, it rides on and turns around later
  charge: { from: 65, within: 0.45, speed: 21, turnRate: 0.75, lead: 0.7 }, // m; rad off its nose; m/s; rad/s: whoever steps aside late enough is missed; share of his own movement it aims ahead of him
  past: [1.1, 2.2], // s straight on after a charge
  // Around a player on foot (machines/rider-turns.ts). They all ride the same way around
  circle: { radius: 30, join: 50, ahead: 0.5, spread: 0.25, near: 9, stuck: { within: 6, time: 2, detour: 2 } }, // m; m from him: farther off they only come closer; rad along the circle it heads for; share of its speed it gives up or adds to keep the gaps even; m: an attacker this near who does not face him rides on; m it has to get on in s, or it leaves the circle for s
  turns: { every: 3.5, most: 7, blind: 1.5 }, // s from the start of one attack to the next; s one may take; s on top of `every` until one comes without seeing him
  flare: { lamp: 2, beam: 1.7, rate: 6, pitch: 1.3, gain: 1.7 }, // the warning of whoever attacks: times the size of his headlight, 1/s it gets there, times the pitch and the loudness of his engine
  // Around a player who drives fast (machines/rider-chase.ts)
  flank: {
    from: 8, until: 5, // m/s he drives at: from there on they ride next to him, until he is slower than that
    ahead: 6, // m in front of his bumper: whoever is farther ahead, and does not ride his way, charges at him
    every: 2, // s from one attack to the next
    gap: 2.8, // m between his side and them
    spacing: 6, // m from one to the next in a column
    back: 5, // s after his attack in which others go to the front
    speed: 32, // m/s at most
    gain: 0.9, // 1/s: how fast they close a gap to their place
    lookAhead: 0.6, // s of his speed they aim ahead of their place
    turnRate: 2.6, // rad/s
    abreast: [3.5, 2], // m from his place, along and across: near enough to attack
    windup: { time: 0.6, off: 1.8 }, // s he opens out before he comes in, m
    swerve: { time: 1.2, across: 8, most: 0.6 }, // s at most; m/s towards him; rad off his way at most
    keep: 0.95, // share of his speed he keeps when he bounces off
    past: 0.9, // s until he looks for his place again
    swipe: 3, // m/s: the player steers into one who does not attack, and hits him at this speed or more: he falls, or dies as if run over
  },
  feelers: 13, // m it looks ahead for walls
  apart: 4,
  repath: 0.5,
  lean: 0.55, // rad at most
  gravity: 16, // m/s²: it leaves the ground over a crest
  hit: { reach: 1.35, height: 1.6, damage: 22, onBike: 11, onFoot: 33, push: 12, again: 1 }, // m from its middle; m his feet may be over the ground; health of a car he drives; of him and of the motorcycle he rides, each; of somebody on foot: two hits kill him at any star; m/s; s before the same one hits him again
  // He and the vehicle the player drives (machines/car-clash.ts). touch: m between them that count as touching; closing: m/s they come
  // together at, or nothing happens; knock, kill: m/s of the player's own speed towards him that knock him over, and that kill him at any
  // star (50 km/h). Slower than that it is his attack: mass in kg of the blow, jolt: m/s it moves the vehicle by at most, arm: how far from its middle it
  // strikes, as a share of the real distance: less spins it less
  ram: { touch: 0.25, closing: 2, knock: 5, kill: 14, mass: 180, jolt: 2.5, arm: 0.2 },
  glance: { off: 0.35, push: 5, keep: 0.8, time: 0.6, turnRate: 5, wobble: 1, beat: 14, settle: 3.5 }, // he bounces off it and rides on: share he turns away from it, along its side; m/s; share of his speed; s, rad/s of that turn; rad he sways, rad/s, 1/s
  clears: 1.1, // m over the ground: from there on it jumps over a car
  crash: 0.35, // of its speed left after it hits a wall
  fall: { drag: 1.3, time: 1.1, lean: 1.45, lying: 0.3 }, // 1/s; s from its death, by a car, to the blast; rad it ends at; m its middle is lifted by when it lies on its side
  knock: { bounce: 0.2, up: 3, spin: 0.28, settle: 2.6, time: 2.6, rise: 0.8, turnRate: 4, off: 0.7 }, // a car hit it: share of its speed it is thrown back with, on top of the shove; m/s; rad/s it skids round at per m/s; 1/s that dies out at; if he lives, s until he lifts it up again, s that takes, rad/s he turns it away from the car at meanwhile, s he rides off that way
  // The rider, when he dies (machines/thrown.ts)
  bike: "rsMaterial1SG", // material of the motorcycle in the models: the rest of them is the rider
  thrown: {
    own: 0.6, // share of his own speed he keeps: over the bonnet of a parked car
    shove: 0.5, // of the shove of the car
    up: 5.5, // m/s: enough for the roof of a car
    shotUp: 1.5, // the same when he is shot: he falls off
    upPerSpeed: 0.08, // m/s more per m/s
    spin: 4, // rad/s
    spinPerSpeed: 0.3,
    radius: 0.4, // m, for walls and cars
    lying: 0.34, // m, his middle over the ground
    bounce: { from: 2.5, up: 0.25, along: 0.6 }, // m/s he lands at; shares of his speed left
    drag: 3.5, // 1/s on the ground
    flop: 9, // 1/s: onto his side
    time: 5, // s until he is gone
  },
  explosion: { radius: 5, damage: 90, push: 11, player: { damage: 18, push: 6 } } satisfies Explosion,
  engine: { every: 0.07, gain: 0.1, near: 8, far: 90 },
} as const;

export const BOSS = {
  name: "Tatu, the demolisher",
  model: "/3D/desert/boss.glb", // art/desert/build_robots.py
  xp: 120,
  health: 18000,

  // When it comes (game/director.ts)
  first: 10, // s after the last star
  again: 120, // s after its end, for whoever fights on

  // Its size from above, for everything that touches it
  half: 7.7, // m to each side
  front: 9.9,
  rear: -8.4,
  deck: 5.7, // m high: somebody who gets that high stands on it
  clearance: 9.5, // m between its middle and a ruin

  // Hitboxes
  hull: [{ size: [12.4, 5.4, 13.6], at: [0, 3, -0.4] }, { size: [4.2, 1.9, 6.2], at: [0, 6.5, 1.3] }],
  weak: { size: [5.6, 4.2, 1.7], at: [0, 3.9, -6.75] }, // the tanks and the engine at the back
  cab: { size: [2.1, 2.1, 2.1], at: [0.63, 6.7, -3.3] },
  blade: { size: [15.4, 6.2, 2], at: [0, 1.2, 8] }, // from the axis it is lifted by
  mul: { hull: 0.5, weak: 2.2, cab: 1.3, turret: 0.5 }, // of the damage, what it loses. The blade stops everything

  // Driving
  arrival: { dist: [110, 170], speed: 9 }, // m from the player
  speed: 5.5, // m/s
  accel: 3.5,
  turnRate: 0.34, // rad/s: whoever runs around it gets to its back
  near: 15, // m: it only turns
  repath: 0.6,
  charge: {
    dist: [16, 85], // m
    within: 0.3, // rad off its nose
    every: [7, 11], // s between two
    windup: 1.7, // s it stands, lowers the blade and roars
    windupTurn: 0.5, // rad/s meanwhile
    speed: 19,
    accel: 13,
    turnRate: 0.1,
    past: 22, // m it goes on behind him
    time: 6, // s at most
    rest: 2.6, // s it stands afterwards
    stunned: 4.5, // s when a ruin stopped it
  },
  ram: { damage: 120, push: 36, again: 4 }, // by the blade: once in a charge
  arc: 0.6, // rad: how far a side gun turns over to the other side
  tracks: { damage: 35, push: 13, again: 0.7 }, // by anything else of it that moves
  car: 1.2, // of the health of a car he drives, per second against it

  // Below this share of its health: faster, no two charges the same, and robots come to help
  rage: { from: 0.5, speed: 1.3, every: 0.6, robots: 3, robotsEvery: 28 },

  // Guns, each with its own health: gone, they are gone
  sightEvery: 0.2,
  turrets: {
    side: {
      health: 1550,
      box: { size: [1.7, 1.7, 3.2], at: [0, 0.7, 0] },
      muzzle: [0, 0.72, 4],
      turn: 1.5, // rad/s
      reach: 85, closest: 7, // m
      aim: 1.3, // s the barrels turn before the first shot
      shots: 24,
      interval: 0.075,
      rest: [2.8, 4.4],
      damage: 9,
      hitChance: { base: 0.5, perMetre: 0.004, min: 0.15 },
      miss: 2.2,
    },
    top: {
      health: 1100,
      box: { size: [2.2, 1.4, 1.9], at: [0, 0.8, 0] },
      muzzle: [0.67, 0.77, 2.7],
      turn: 2,
      reach: 85, closest: 0,
      aim: 0.9,
      shots: 4,
      interval: 0.3,
      rest: [3, 4.5],
      damage: 22,
      hitChance: { base: 0.6, perMetre: 0.004, min: 0.2 },
      miss: 1.8,
    },
  },
  lostTurret: 0.05, // of its health it loses with each
  tracer: { width: 0.035, color: [3.5, 1.1, 0.35], speed: 260, length: 8 },
  eye: { calm: [3, 0.1, 0.04], angry: [14, 0.7, 0.2] },
  turretExplosion: { radius: 5, damage: 60, push: 6, player: { damage: 8, push: 4 } } satisfies Explosion,
  // Its end: small blasts all over it, then the big one
  end: { time: 4.5, every: 0.32, small: { radius: 4, damage: 60, push: 6, player: { damage: 6, push: 4 } } satisfies Explosion, big: { radius: 18, damage: 500, push: 20, player: { damage: 45, push: 14 } } satisfies Explosion },
  wreck: 25, // s it burns
  engine: { every: 0.13, gain: 0.3, near: 14, far: 190 },
  shake: { size: 0.05, charge: 0.16, reach: 70 }, // m the picture moves next to it
} as const;
