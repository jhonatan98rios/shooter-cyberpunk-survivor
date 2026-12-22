// Car numbers. Units: metres, seconds, radians.

export type CarType = {
  model: string; // GLB, front +Z, wheels standing on y = 0. Its wheel nodes are called Wheel_FL..., the rest is body
  wreck: string; // GLB that replaces it once it has blown up, same origin. The node called Fire burns
  half: { x: number; z: number }; // half the width and length of the body
  hitbox: readonly { size: readonly [number, number, number]; y: number; z: number }[]; // boxes that stop bullets: hull and cabin
  health: number;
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
};

export const PANAMERA: CarType = {
  model: "/3D/cars/porsche_panamera.glb",
  wreck: "/3D/cars/porsche_panamera_wreck.glb",
  half: { x: 0.98, z: 2.5 },
  hitbox: [
    { size: [1.95, 0.75, 4.95], y: 0.6, z: 0 },
    { size: [1.5, 0.45, 2.7], y: 1.18, z: -0.3 },
  ],
  health: 800, // 40 pistol bullets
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

export const CARS = {
  enterDistance: 1.6, // m from the bodywork
  exitGap: 0.25, // m between the bodywork and the player who gets out
  shownTime: 3, // s the health bar of a car stays up after the player shoots it
  // When its health runs out. A rocket does 320 within 7 m.
  explosion: {
    radius: 8, // m
    height: 1, // m above the ground
    damage: 250, // on enemies and other cars, at the centre
    playerDamage: 120, // on the player on foot, at the centre. Inside the car he dies
    deathDelay: 1.5, // s the world goes on after it kills him, before the death screen
  },
  flames: { glow: 2.2, stretch: 0.16, sway: 0.07 }, // of a wreck: brightness, how much their height changes, m they lean per m of height
} as const;

// Parked along the kerbs. The places are the same in every run.
export const PARKING = {
  seed: 3, // this one leaves a car right next to where the run starts
  gap: [18, 70], // m between two cars, bumper to bumper, random between
  junctionClear: 24, // m kept free on both sides of a junction
  endMargin: 12, // m kept from the end of a road
  kerbGap: 0.35, // m between the wheels and the kerb
  jitter: 0.15, // m, random sideways offset
} as const;

// Third person, high behind the car.
export const CHASE_CAMERA = {
  height: 9.5,
  distance: 10.5,
  speedBack: 4, // m farther back at full speed
  lookAhead: 3.5, // m in front of the car that the camera aims at
  turnRate: 4, // 1/s: how fast it swings behind the car
  lookReturn: 1.5, // 1/s: how fast a look to the side with the mouse goes back while driving
  wallGap: 0.5, // m kept from a building
} as const;
