import { PANAMERA } from "../../config/cars";
import { POLICE } from "../../config/enemies";
import type { CityMap } from "../types";
import { ACCENTS, KEY_LIGHT } from "./lights";
import { buildNeon } from "./neon";
import { parkingSpots } from "./parking";
import { FENCES, LOTS, NAV, onKerb, SIDEWALK_W, START, VIEWS } from "./plan";
import { PUDDLE_ROADS } from "./puddles";
import { buildStreet } from "./street";

// Downtown: a closed ring of two long avenues joined by three streets, towers all around.
export const DOWNTOWN: CityMap = {
  music: "/music/into-world-unknown.m4a",
  lots: LOTS,
  fences: FENCES,
  nav: NAV,
  sidewalk: SIDEWALK_W,
  onKerb,
  parkedCars: () => parkingSpots(PANAMERA).map((pose) => ({ type: PANAMERA, pose })),
  start: START,
  foes: POLICE,
  views: VIEWS,
  keyLight: KEY_LIGHT,
  accents: ACCENTS,
  puddles: PUDDLE_ROADS,
  buildStreet,
  buildNeon,
};
