// Hacks: what they do and what they take to load. Units: metres, seconds. A first guess, to tune by playing
// (docs/cyberpunk-features.md).

// A hack of 3 RAM occupies 3 RAM for 3 seconds while it loads (hacks/ram.ts).
export const RAM = { start: 3, speed: 1 } as const; // speed: RAM loaded per second, by each hack

export const HACK = {
  range: 40, // m, only when he presses the key
  droneAngle: 0.055, // rad (3 deg) off the crosshair that still counts for a drone: it is small and moves
  lookEvery: 0.1, // s between two looks at what is under the crosshair
} as const;

// The versions of a hack, by their item in the shop. He takes one for cars and one for drones into a run.
// The car drives in anticlockwise circles, seen from above. time: s it circles. explodes: at the end of that.
export type CarHack = { ram: number; time: number; explodes: boolean };
export const CAR_HACKS = {
  carHack: { ram: 3, time: 3, explodes: false },
  carLonger: { ram: 4, time: 4, explodes: false },
  carExplosive: { ram: 5, time: 3, explodes: true },
} as const satisfies Record<string, CarHack>;
export type CarHackId = keyof typeof CAR_HACKS;
export const CIRCLING = {
  speed: 12, // m/s: about one turn in 3 s, 9 m wide. Kills an officer, nearly a trooper
  blinks: [2, 11], // per second, at the start and at the end: a car that will explode blinks and beeps faster and faster
} as const;

// The drone loses control. ally: s it first fights for him. dives: it throws itself at the nearest enemy; if not, or
// with no enemy around, it falls where it is. It explodes in every version (config/drones.ts).
export type DroneHack = { ram: number; ally: number; dives: boolean };
export const DRONE_HACKS = {
  droneHack: { ram: 2, ally: 0, dives: false },
  droneKamikaze: { ram: 3, ally: 0, dives: true },
  droneAlly: { ram: 5, ally: 3, dives: true },
} as const satisfies Record<string, DroneHack>;
export type DroneHackId = keyof typeof DRONE_HACKS;

export type HackId = CarHackId | DroneHackId;
export const RAM_OF: Record<HackId, number> = {
  carHack: CAR_HACKS.carHack.ram,
  carLonger: CAR_HACKS.carLonger.ram,
  carExplosive: CAR_HACKS.carExplosive.ram,
  droneHack: DRONE_HACKS.droneHack.ram,
  droneKamikaze: DRONE_HACKS.droneKamikaze.ram,
  droneAlly: DRONE_HACKS.droneAlly.ram,
};

// Marks on what is being hacked.
export const HACK_FX = {
  color: [0.02, 0.6, 0.75], // brighter turns white
  ring: { from: 1.2, to: 0.6, turn: 2.5, opacity: 0.8 }, // it closes in on the target while loading, as shares of its size; turn: rad/s
  glitch: { rate: 22, life: [0.2, 0.45], size: [0.05, 0.16], rise: [0.6, 2.2], drift: 1.4 }, // puffs per second around a hacked car
  blink: { color: [2.5, 0.12, 0.08], life: [0.12, 0.12], size: [1.6, 2.2], rise: [0, 0], drift: 0 }, // over a car that will explode
} as const;
