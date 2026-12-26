import type { Explosion } from "../fx/explosions";

// The attack helicopter of five stars (air/pilot.ts flies it, air/helicopter.ts draws it).
// Units: metres, seconds, radians. Positions on it are in its own space: +Z is the nose, +X its left.

export const HELICOPTER = {
  name: "Attack helicopter",
  model: "/3D/helicopter.glb", // art/helicopter/build_helicopter.py
  xp: 60,
  health: 2500,
  weakMul: 2, // damage multiplier for a hit on the tail
  body: [ // hitboxes: size and centre
    { size: [2.3, 2.5, 6.2], at: [0, 0.2, 0.7] },
    { size: [0.6, 0.7, 4], at: [0, 0.6, -4.2] },
  ],
  tail: { size: [1.2, 2.4, 1.9], at: [0.1, 1.2, -6.8] }, // the weak spot: fin and tail rotor

  cabin: [0, 0.2, 2.6], // where the falcon eyes aim at when not at the tail

  // When it comes (game/director.ts)
  first: 20, // s after the last star
  every: [60, 90], // s from the moment one crashes to the next, random between
  instead: 5, // spawns that do not come because of it

  // Flying. It keeps to the air over the roads: most buildings are higher than it flies.
  altitude: 22,
  arrival: { path: 140, altitude: 60 }, // comes from about this far by road, this high
  cruise: 18, // m/s
  accel: 9, // m/s²
  climb: 9, // m/s
  slowing: 0.8, // 1/s: it goes for a point at this share of the distance per second, so it does not overshoot
  range: [35, 50], // m along the road from the player, back and forth
  sway: 0.35, // share of half the road width it moves sideways
  passEvery: [14, 22], // s between two flights over his head to the other side of him
  minRange: 25, // m: with less road than this on its side it goes to the other one
  nodeRadius: 8, // m: a junction counts as reached
  turnRate: 2, // rad/s
  broadside: 1.2, // rad off the player its nose points while it does not attack: that shows its tail
  tilt: { perAccel: 0.03, perSpeed: 0.012, max: 0.35, rate: 3 }, // rad per m/s² and per m/s; 1/s

  // Attacks, only with a clear line to the player
  sightEvery: 0.2, // s between two looks
  reach: 75, // m
  gun: {
    muzzle: [0, -1.16, 4.2],
    aim: 1, // s the searchlight stays on him before the first shot
    shots: 10,
    interval: 0.1,
    rest: 3, // s after a burst
    lost: 1, // s after losing sight of him while aiming
    damage: 5,
    hitChance: 0.55, // standing; a runner is hit less (EVASION_MAX in config/enemies.ts)
    miss: 2.5, // m around him
  },
  rockets: {
    pods: [[1.75, -0.62, 0.9], [-1.75, -0.62, 0.9]], // one flies from each
    first: 5, // s after it arrives
    every: 12,
    gap: 0.25, // s between the two
    flight: 1.5, // s from the mark on the ground to the blast
    lead: 0.75, // s of the player's movement the second one is aimed ahead
    size: 0.14, // m, thickness
    mark: { color: [2.4, 0.25, 0.2], opacity: 0.55, height: 0.2 }, // the ring on the ground, as wide as the blast; it fills up until the rocket lands. height: m, clear of the sidewalk
    explosion: { radius: 5, damage: 0, push: 0, player: { damage: 35, push: 8 }, onlyPlayer: true } satisfies Explosion,
  },

  light: { at: [0, -0.9, 3], radius: 2.4, calm: [0.5, 0.65, 0.9], angry: [1.6, 0.25, 0.2], opacity: 0.22 }, // the searchlight; radius: m on the ground
  rotor: { main: 26, tail: 40 }, // rad/s
  sound: { every: 0.085, gain: 0.3, near: 18, far: 160 }, // one beat of the blades: s apart, loudest within `near` m, silent past `far`
  tracer: { width: 0.03, color: [3, 0.9, 0.4], speed: 240, length: 7 },

  // Shot down
  fall: { gravity: 7, spin: 5, drag: 0.6 }, // m/s², rad/s reached, 1/s of its speed lost
  smoke: { from: 0.5, rate: 14 }, // share of the health, puffs per second when it falls (fewer when only hurt)
  crash: { height: 1.5, burn: 5 }, // m above the ground where it breaks; s the fire stays
  explosion: { radius: 10, damage: 250, push: 16, player: { damage: 50, push: 10 } } satisfies Explosion,
} as const;
