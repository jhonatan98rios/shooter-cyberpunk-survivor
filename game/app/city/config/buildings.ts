import type { FallStyle } from "../buildings/fall";
import type { AssetKey } from "./assets";

// Buildings that can be brought down. Units: metres, seconds, m/s.

export type Destructible = {
  name: string; // on its health bar
  model: string; // the fractured version, same place and size as the whole one
  health: number;
  fall?: Partial<FallStyle>; // where it differs from BUILDINGS.fall
};

// One full magazine of the missile launcher: 3 missiles of 960. A little less than 2880, so that a missile that goes off
// just in front of the wall still counts. A car that blows up takes 250.
const HEALTH = 2700;

// For a building too wide to topple, which would stay standing: it caves in.
const CAVES_IN: Partial<FallStyle> = { out: 1.5, grip: 0.02, room: 0.3 };
// For one of a single floor: its blocks are as high as itself and would stand on each other.
const GOES_FLAT: Partial<FallStyle> = { ...CAVES_IN, room: 0.5 };

// Only the models listed here take damage. The others need a fractured version first (art/buildings).
export const DESTRUCTIBLE: Partial<Record<AssetKey, Destructible>> = {
  brutalist: { name: "Tower", model: "/buildings/commercial_01/collapse.glb", health: HEALTH },
  money_tower: { name: "Money Tower", model: "/buildings/money_tower/collapse.glb", health: HEALTH },
  tower: { name: "Apartment Tower", model: "/buildings/tower/collapse.glb", health: HEALTH },
  bank: { name: "Bank", model: "/buildings/bank/collapse.glb", health: HEALTH, fall: CAVES_IN },
  soviet: { name: "Housing Block", model: "/buildings/soviet/collapse.glb", health: HEALTH, fall: CAVES_IN },
  building: { name: "Building", model: "/buildings/building/collapse.glb", health: HEALTH, fall: CAVES_IN },
  police: { name: "Police Station", model: "/buildings/police/collapse.glb", health: HEALTH, fall: CAVES_IN },
  neon_mall: { name: "Neon Mall", model: "/buildings/neon_mall/collapse.glb", health: HEALTH, fall: CAVES_IN },
  construction: { name: "Construction Site", model: "/buildings/construction/collapse.glb", health: HEALTH, fall: CAVES_IN },
  fastfood: { name: "Fast Food", model: "/buildings/fastfood/collapse.glb", health: HEALTH, fall: GOES_FLAT },
  grocery: { name: "Grocery", model: "/buildings/grocery/collapse.glb", health: HEALTH, fall: GOES_FLAT },
};

export const BUILDINGS = {
  carShare: 1, // of the health a car loses when it runs into one: 200 at 72 km/h, 578 at top speed
  bulletShare: 0.1, // of a bullet's damage; explosions count in full
  shownTime: 3, // the health bar stays up after a hit
  atOnce: 2, // how many come down at the same time; the next ones wait standing
  fuse: 0.9, // from the last hit to the fall: charges go off and the smoke hides the swap of the models
  fall: { out: 0.6, spin: 0.8, grip: 0.2, timeLimit: 16 }, // little grip: with more of it the middle of the tower stays standing
  // Blocks that end up on a street are solid for a while, then sink until only `leftover` of them sticks out.
  street: { overlap: 1.5, clearAfter: 10, sinkTime: 2.5, leftover: 0.18 },
  // Being under a block that moves faster than minSpeed, falling or rolling. Once per building.
  crush: { minSpeed: 1, player: 0.7, car: 0.7, shove: 14 }, // shares of the maximum health; a car nobody drives is wrecked
  shake: { size: 0.22, reach: 130, time: 3.5 }, // m; it fades to nothing at `reach` from the building
  smokeCards: { full: 190, simple: 110 }, // most at once; simple: the low and medium quality tiers
  smokeTint: [0.2, 0.185, 0.19],
} as const;
