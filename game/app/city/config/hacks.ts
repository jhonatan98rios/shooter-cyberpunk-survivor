// Hacks: what they do and what they take to load. Units: metres, seconds. A first guess, to tune by playing
// (docs/cyberpunk-features.md).

// A hack of 3 RAM occupies 3 RAM for 3 seconds while it loads (hacks/ram.ts).
export const RAM = { start: 3, speed: 1 } as const; // speed: RAM loaded per second, by each hack

export const HACK = {
  range: 40, // m, only when he presses the key
  droneAngle: 0.055, // rad (3 deg) off the crosshair that still counts for a drone: it is small and moves
  lookEvery: 0.1, // s between two looks at what is under the crosshair
} as const;

// The car drives in anticlockwise circles, seen from above.
export type CarHack = { ram: number; time: number }; // time: s it circles
export const CAR_HACK: CarHack = { ram: 3, time: 3 };
export const CIRCLING = { speed: 12 } as const; // m/s: about one turn in 3 s, 9 m wide. Kills a ganger, nearly an officer

// The drone loses control: it falls and explodes where it lands.
export type DroneHack = { ram: number };
export const DRONE_HACK: DroneHack = { ram: 2 };

// What each hack takes, by its item in the shop.
export const RAM_OF = { carHack: CAR_HACK.ram, droneHack: DRONE_HACK.ram };

// Marks on what is being hacked.
export const HACK_FX = {
  color: [0.02, 0.6, 0.75], // brighter turns white
  ring: { from: 1.2, to: 0.6, turn: 2.5, opacity: 0.8 }, // it closes in on the target while loading, as shares of its size; turn: rad/s
  glitch: { rate: 22, life: [0.2, 0.45], size: [0.05, 0.16], rise: [0.6, 2.2], drift: 1.4 }, // puffs per second around a hacked car
} as const;
