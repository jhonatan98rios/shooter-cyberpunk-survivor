import type * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Look, Pose } from "../cars/car";
import type { CarType } from "../config/cars";
import type { Foes } from "../config/enemies";
import type { Rect } from "../core/collision";
import type { Ground } from "../core/ground";
import type { Nav } from "../enemies/nav";
import type { Accent, KeyLight } from "../world/lighting";
import type { MistTone } from "../world/haze";
import type { LampHead, LedRun, NeonPoint } from "../world/neon";
import type { RoadMask } from "../world/puddles";
import type { Lot } from "./lot";

// A map: everything the game knows about the place it is played in. Each map is a folder in maps/ that exports one of
// these and builds it any way it likes; the rest of the game never looks inside that folder. Units: metres, Y up.

export type CityMap = {
  music: string; // the file under public/. Who made it: public/music/metadata.json
  ground?: Ground; // how high the ground is; without, flat at 0
  sky?: { color: number; inline: number }; // of the sky and the fog; without, the night of the city. inline: as RENDER.skyInline
  sand?: boolean; // the wind carries sand here, instead of the rain
  lots: readonly Lot[]; // the buildings
  props?: readonly Lot[]; // other models that stand around, solid as ASSETS.solids says. Nothing breaks them
  openLots?: boolean; // people get as far as their walls and onto their flat roofs (ASSETS.solids); without, no farther than the footprint
  fences: readonly { x: number; z: number; sx: number; sz: number }[]; // the other walls nobody gets through: middle and size
  nav: Nav; // the roads: who drives or flies follows them
  footNav?: Nav; // the ways for people on foot, where they have more than the roads
  sidewalk: number; // m, how wide it is on each side of a road
  onKerb: (x: number, z: number) => boolean; // is the ground here as high as a kerb? If not, it is the road
  parkedCars: () => Parked[];
  start: Pose; // the player's
  bigNav?: Nav; // the ways the boss fits through
  foes: Foes; // who comes after him
  views: { aerial: View } & Record<string, View>; // aerial: the first one
  keyLight: KeyLight;
  accents: readonly Accent[];
  mist?: MistTone; // without: in the colour of the light next to it
  puddles?: RoadMask; // where they may lie; without, there are none
  buildStreet: (look: { shafts: boolean; lampGlow: number }) => Street;
  buildNeon: () => Neon;
};

export type Parked = { type: CarType; pose: Pose; look?: Look };

export type View = { pos: [number, number, number]; target: [number, number, number]; fog: number }; // camera preset

export type Street = {
  group: THREE.Group; // bullets stop on it
  lampHeads: LampHead[]; // real light and haze hang on them
  poles: Rect[]; // lamp and signal posts, for the cars
  load?: (loader: GLTFLoader, simple: boolean) => Promise<void>; // models of its own. simple: Quality.simpleMaterials
  update?: (t: number) => boolean; // every frame, t in s: lights that blink, things that move. True when a lamp changed its level
};

export type Neon = { group: THREE.Group; points: NeonPoint[]; leds: LedRun[] };
