import type { CityMap } from "../types";
import { ACCENTS, buildNeon } from "./neon";
import { parkingSpots } from "./parking";
import { FENCES, FOOT_NAV, HOUSES, LENGTH, MANSION, NAV, onKerb, SIDEWALK_W, START, STREET_HALF, VIEWS } from "./plan";
import { buildStreet } from "./street";

// The suburb: one straight street of low houses, for running over the roofs. The houses are plain blocks for now.
export const SUBURB: CityMap = {
  lots: [],
  fences: FENCES,
  houses: [...HOUSES, ...MANSION],
  nav: NAV,
  footNav: FOOT_NAV,
  sidewalk: SIDEWALK_W,
  onKerb,
  parkingSpots,
  start: START,
  views: VIEWS,
  // same direction as downtown, the shadow box fitted around the walls of this map plus about 10 m
  keyLight: { zCentre: 0, position: [-442, 255, 187], shadowBox: { left: -120, right: 120, top: 105, bottom: -100, near: 360, far: 730 } },
  accents: ACCENTS,
  puddles: {
    area: { x0: -LENGTH, x1: LENGTH, z0: -STREET_HALF, z1: STREET_HALF },
    uniforms: { streetHalf: { value: STREET_HALF } },
    declare: /* glsl */ `    uniform float streetHalf;`,
    mask: /* glsl */ `      float road = 1.0 - smoothstep(streetHalf - 1.0, streetHalf - 0.4, abs(p.y));`,
  },
  buildStreet,
  buildNeon,
};
