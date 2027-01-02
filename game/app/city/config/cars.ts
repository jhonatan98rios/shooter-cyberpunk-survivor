import type { Explosion } from "../fx/explosions";

// Car numbers. Units: metres, seconds, radians.

export type CarType = {
  model?: string; // none: somebody else draws it (config/bikes.ts). GLB, front +Z, wheels standing on y = 0. Its wheel nodes are called Wheel_FL..., the rest is body
  wreck?: string; // GLB that replaces it once it has blown up, same origin. The node called Fire burns
  half: { x: number; z: number }; // half the width and length of the body
  hitbox: readonly { size: readonly [number, number, number]; y: number; z: number }[]; // boxes that stop bullets: hull and cabin
  load?: CarType["hitbox"][number]; // the same for what only some of them carry: the node called Load
  skins?: readonly string[]; // other colours: textures that take the place of the one of the node called Body
  engine: { y: number; z: number }; // m: where the smoke comes out, on the bonnet
  health: number;
  mass: number; // kg: how the blow of a crash is shared
  inertia?: number; // kg m²: how hard it is to spin. None: as a solid box
  wheelbase: number;
  wheelRadius: number;
  accel: number; // m/s², fades to 0 at maxSpeed
  brake: number; // m/s²
  coast: number; // m/s² lost with no pedal pressed
  maxSpeed: number; // m/s
  reverseSpeed: number; // m/s
  steer: { max: number; atSpeed: number; rate: number }; // angle of the front wheels standing still and at maxSpeed; rate: 1/s
  scrapeTurn: number; // rad/s: how fast a wall it scrapes turns it parallel
  grip: { road: number; handbrake: number }; // 1/s: how fast a sideways slide dies out
  explosion?: Explosion; // none: EXPLOSIONS.car
  // A motorcycle: it leans, falls over and jumps over crests, and the player on it is hit by what is meant for him.
  bike?: {
    gravity: number; // m/s²
    leanRate: number; // 1/s
    fallRate: number; // 1/s, onto its side
    crashShare: number; // of the health a crash costs a car
    fall: { from: number; damage: number; most: number; keep: number; up: number }; // the crash that throws him off
  };
};

export const PANAMERA: CarType = {
  model: "/3D/cars/porsche_panamera.glb",
  wreck: "/3D/cars/porsche_panamera_wreck.glb",
  half: { x: 0.98, z: 2.5 },
  hitbox: [
    { size: [1.95, 0.75, 4.95], y: 0.6, z: 0 },
    { size: [1.5, 0.45, 2.7], y: 1.18, z: -0.3 },
  ],
  engine: { y: 0.85, z: 1.6 },
  health: 800, // 40 pistol bullets
  mass: 2000,
  wheelbase: 2.91,
  wheelRadius: 0.373,
  accel: 13,
  brake: 26,
  coast: 3,
  maxSpeed: 34, // ~120 km/h
  reverseSpeed: 9,
  steer: { max: 0.6, atSpeed: 0.075, rate: 7 },
  scrapeTurn: 3.5,
  grip: { road: 9, handbrake: 1.6 },
};

// The police cars start from the Panamera and change what makes them different. The GLBs come from art/cars/rig_police.py.
export const POLICE_CAR: CarType = {
  ...PANAMERA,
  model: "/3D/cars/police_car_rigged.glb",
  wreck: "/3D/cars/police_car_wreck.glb",
  half: { x: 1.02, z: 2.8 },
  hitbox: [
    { size: [2, 0.8, 5.6], y: 0.63, z: 0 },
    { size: [1.6, 0.55, 2.6], y: 1.3, z: -0.4 },
  ],
  engine: { y: 1, z: 1.8 },
  mass: 1900,
  wheelbase: 3.2,
  wheelRadius: 0.371,
};

// Heavy: hard to shove, takes more to blow up.
export const POLICE_RANGER: CarType = {
  ...PANAMERA,
  model: "/3D/cars/ford_ranger_raptor_police_rigged.glb",
  wreck: "/3D/cars/ford_ranger_raptor_police_wreck.glb",
  half: { x: 1.05, z: 2.65 },
  hitbox: [
    { size: [2.05, 0.95, 5.3], y: 0.82, z: 0 },
    { size: [1.6, 0.6, 2.1], y: 1.58, z: 0.15 },
  ],
  engine: { y: 1.25, z: 1.7 },
  health: 1200,
  mass: 2600,
  wheelbase: 3.28,
  wheelRadius: 0.427,
  accel: 11,
  maxSpeed: 31,
};

// The old sedan of the suburb (art/props/suburb_cars.py): light, slower than a sports car and half as tough.
export const OLD_CAR: CarType = {
  ...PANAMERA,
  model: "/3D/cars/old_car_01.glb",
  wreck: "/3D/cars/old_car_01_wreck.glb",
  half: { x: 0.86, z: 2.2 },
  hitbox: [
    { size: [1.7, 0.7, 4.35], y: 0.57, z: 0 },
    { size: [1.35, 0.47, 1.9], y: 1.15, z: -0.3 },
  ],
  load: { size: [1.15, 0.45, 0.95], y: 1.65, z: -0.33 }, // the drums of water on its roof
  skins: ["/3D/cars/old_car_01_mustard.webp", "/3D/cars/old_car_01_white.webp"],
  engine: { y: 0.92, z: 1.4 },
  health: 450,
  mass: 1200,
  wheelbase: 2.5,
  wheelRadius: 0.3,
  accel: 9,
  brake: 20,
  maxSpeed: 25, // 90 km/h
  reverseSpeed: 7,
  steer: { max: 0.6, atSpeed: 0.09, rate: 6 },
  grip: { road: 7, handbrake: 1.4 },
};

// The old pickup: heavy, takes long to get going, and hard to stop once it does.
export const OLD_TRUCK: CarType = {
  ...PANAMERA,
  model: "/3D/cars/old_truck_01.glb",
  wreck: "/3D/cars/old_truck_01_wreck.glb",
  half: { x: 0.94, z: 2.48 },
  hitbox: [
    { size: [1.86, 0.8, 4.95], y: 0.72, z: 0 },
    { size: [1.5, 0.62, 1.1], y: 1.4, z: 0.2 },
  ],
  load: { size: [1.6, 0.25, 1.75], y: 1.245, z: -1.45 }, // on the bed: generator, drum of cable, solar panel
  skins: ["/3D/cars/old_truck_01_red.webp", "/3D/cars/old_truck_01_navy.webp"],
  engine: { y: 1.12, z: 1.6 },
  health: 750,
  mass: 2100,
  wheelbase: 2.9,
  wheelRadius: 0.36,
  accel: 7.5,
  brake: 18,
  maxSpeed: 26, // 94 km/h
  reverseSpeed: 7,
  steer: { max: 0.58, atSpeed: 0.09, rate: 5 },
  grip: { road: 7, handbrake: 1.4 },
};

export const CARS = {
  enterDistance: 1.6, // m from the bodywork
  exitGap: 0.25, // m between the bodywork and the player who gets out
  shownTime: 3, // s the health bar of a car stays up after the player shoots it
  explosionHeight: 1, // m above the ground, when its health runs out (EXPLOSIONS.car in config/explosions.ts)
  // Hitting an enemy. Slower than minSpeed only pushes him aside; from there on he falls and loses damage * speed².
  // Enough to kill: an officer at 32 km/h, a trooper at 43, a tactical at 71, a riot at 84, a soldier at 108.
  runOver: {
    minSpeed: 5, // m/s (18 km/h)
    damage: 0.5, // health per (m/s)²
    push: { ahead: 1.25, side: 0.35 }, // speed he is thrown at, as a share of the car's; side: per metre he was off its middle
  },
  // Smoke from the engine of a damaged car, and flames when it is about to blow up.
  smoke: {
    from: 0.7, // share of the health
    fireFrom: 0.25,
    distance: 90, // m from the viewer
    count: 240, // puffs in the air at the same time, all cars together
    opacity: 0.7,
    light: 0x9a9aa2, // at `from`
    dark: 0x3a3840, // with no health left
    rate: [7, 15], // puffs per second, at `from` and with no health left
    puff: { life: [1, 1.8], size: [0.08, 0.34], rise: [1, 1.7], drift: 0.35 },
    wreckRate: 11,
    wreckPuff: { life: [2.4, 3.6], size: [0.25, 0.95], rise: [1.2, 1.9], drift: 0.4 },
    flameCount: 40,
    flameRate: 26,
    flame: { life: [0.25, 0.5], size: [0.2, 0.12], rise: [1.2, 2.2], drift: 0.3 },
    flameColor: [3, 0.9, 0.12],
  },
  flames: { glow: 2.2, stretch: 0.16, sway: 0.07 }, // of a wreck: brightness, how much their height changes, m they lean per m of height
} as const;

// Cars that hit each other (cars/crash.ts). The damage is the same against a wall.
export const CRASH = {
  bounce: 0.2, // share of the speed they part with again
  bounceFrom: 1, // m/s: slower than this one only pushes the other
  friction: 0.4, // how hard the bodies rub along each other, as a share of how hard they press
  spinFade: 4, // 1/s: how fast the spin of a crash dies out
  // From a hit at `from` m/s, the tyres slide as with the handbrake and get their grip back over `time`: the car is
  // thrown off its line.
  loose: { from: 3, time: 0.8 },
  // Each car loses damage * speed², with the speed they ran into each other at, or into the wall. Out of 800: 50 at 36 km/h, 200 at 72,
  // 578 at top speed.
  minSpeed: 4, // m/s (14 km/h): slower than this does no harm
  damage: 0.5, // health per (m/s)²
  // The one at the wheel, by the same speed. Out of 100 and without armor: 6 at 36 km/h, 24 at 72, 69 at top speed.
  driver: { minSpeed: 8, damage: 0.06 },
} as const;

// Parked along the kerbs. The places are the same in every run.
export const PARKING = {
  seed: 3, // this one leaves a car right next to where the run starts
  gap: [18, 70], // m between two cars, bumper to bumper, random between
  junctionClear: 24, // m kept free on both sides of a junction
  endMargin: 12, // m kept from a bend or the end of a road
  kerbGap: 0.35, // m between the wheels and the kerb
  jitter: 0.15, // m, random sideways offset
} as const;

// Third person, high behind the car.
export const CHASE_CAMERA = {
  height: 9.5,
  distance: 10.5,
  overHill: 3, // m over the ground at least, with a hill behind the car
  speedBack: 4, // m farther back at full speed
  lookAhead: 3.5, // m in front of the car that the camera aims at
  turnRate: 4, // 1/s: how fast it swings behind the car
  hopRate: 5, // 1/s: how fast it follows a motorcycle up and down
  lookReturn: 1.5, // 1/s: how fast a look to the side with the mouse goes back while driving
  wallGap: 0.5, // m kept from a building
} as const;
