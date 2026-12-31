import { DESERT_FOES } from "../../config/enemies";
import { OLD_CAR, OLD_TRUCK } from "../../config/cars";
import type { NeonPoint } from "../../world/neon";
import * as THREE from "three";
import type { CityMap } from "../types";
import { BIG_NAV, dunes, FENCES, FIRES, NAV, RUINS, START, VIEWS } from "./plan";
import { buildStreet } from "./street";

// The desert: open dunes and the ruins the sand has not covered yet, with the whole city on the horizon (docs/desert.md).

const CAMP = 0xff7a26;
// The city is the only big light: warm, low, from the north.
const FROM_CITY: [number, number, number] = [260, 420, -860];

// Left behind when the people were moved out, and half under the sand by now.
const WRECKS = [
  [-8, 262, 0.4], [34, 236, 2.2], [-46, 150, 1.1], [92, 40, 0.3], [22, -8, 2.7], [-250, 122, 1.4], [-300, 108, 0.2], [282, 150, 0.9], [350, 104, 2.4], [-196, -150, 1.8], [226, -196, 0.6], [30, -286, 2],
] as const;

export const DESERT: CityMap = {
  music: "/music/path-of-stars.m4a",
  ground: dunes,
  sky: { color: 0x2c1826, inline: 0x1a0a18 },
  sand: true,
  lots: [],
  props: RUINS,
  openLots: true,
  fences: FENCES,
  nav: NAV,
  bigNav: BIG_NAV,
  sidewalk: 0,
  onKerb: () => false,
  parkedCars: () => WRECKS.map(([x, z, yaw], i) => ({ type: i % 3 === 1 ? OLD_TRUCK : OLD_CAR, pose: { x, z, yaw }, look: { skin: i % 3, load: false } })),
  start: START,
  foes: DESERT_FOES,
  views: VIEWS,
  keyLight: { zCentre: 0, position: FROM_CITY, color: 0xffc49c, intensity: 3, fill: { sky: 0xa08098, ground: 0x4a3028 }, shadowBox: { left: -560, right: 560, top: 260, bottom: -260, near: 560, far: 1420 } },
  accents: [
    { color: 0xff5a2a, intensity: 160, range: 90, position: [18, 16, 198] },
    { color: 0xff7a26, intensity: 160, range: 90, position: [-280, 16, 100] },
    { color: 0xff3a2e, intensity: 160, range: 90, position: [70, 16, -20] },
    { color: 0xff7a26, intensity: 160, range: 90, position: [256, 16, -210] },
  ],
  mist: { color: 0xb8683c, own: 0.3, strength: 0.7 },
  buildStreet,
  buildNeon: () => ({
    group: new THREE.Group(),
    leds: [],
    points: FIRES.map((f): NeonPoint => ({ x: f.x, y: dunes(f.x, f.z) + 1.7, z: f.z, color: CAMP, lot: -1 })),
  }),
};
