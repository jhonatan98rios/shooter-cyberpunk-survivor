import type * as THREE from "three";
import type { Pose } from "../cars/car";
import type { HouseKind } from "../config/buildings";
import type { CarType } from "../config/cars";
import type { Rect } from "../core/collision";
import type { Nav } from "../enemies/nav";
import type { Accent, KeyLight } from "../world/lighting";
import type { LampHead, LedRun, NeonPoint } from "../world/neon";
import type { RoadMask } from "../world/puddles";
import type { Lot } from "./lot";

// A map: everything the game knows about the place it is played in. Each map is a folder in maps/ that exports one of
// these and builds it any way it likes; the rest of the game never looks inside that folder. Units: metres, Y up.

export type CityMap = {
  lots: readonly Lot[]; // the buildings
  openLots?: boolean; // people get as far as their walls and onto their flat roofs (ASSETS.solids); without, no farther than the footprint
  fences: readonly { x: number; z: number; sx: number; sz: number }[]; // the other walls nobody gets through: middle and size
  houses: readonly House[]; // plain blocks with a flat roof the player can stand on; the map draws them in buildStreet
  nav: Nav; // the roads: who drives or flies follows them
  footNav?: Nav; // the ways for people on foot, where they have more than the roads
  sidewalk: number; // m, how wide it is on each side of a road
  onKerb: (x: number, z: number) => boolean; // is the ground here as high as a kerb? If not, it is the road
  parkingSpots: (type: CarType) => Pose[]; // parked cars
  start: Pose; // the player's
  views: { aerial: View } & Record<string, View>; // aerial: the first one
  keyLight: KeyLight;
  accents: readonly Accent[];
  puddles: RoadMask; // where they may lie
  buildStreet: (look: { shafts: boolean; lampGlow: number }) => Street;
  buildNeon: () => Neon;
};

export type House = { x: number; z: number; sx: number; sz: number; h: number; kind: HouseKind }; // middle, size and height; kind: what it takes to bring it down (config/buildings.ts)

export type View = { pos: [number, number, number]; target: [number, number, number]; fog: number }; // camera preset

export type Street = {
  group: THREE.Group; // bullets stop on it
  lampHeads: LampHead[]; // real light and haze hang on them
  poles: Rect[]; // lamp and signal posts, for the cars
  houses?: Houses; // how it draws CityMap.houses
  update?: (t: number) => boolean; // every frame, t in s: lights that blink. True when a lamp changed its level
};

// The numbers are places in CityMap.houses.
export type Houses = {
  setGone: (house: number, gone: boolean) => void; // takes one away, or puts it back
  material: (house: number) => THREE.Material;
};

export type Neon = { group: THREE.Group; points: NeonPoint[]; leds: LedRun[] };
