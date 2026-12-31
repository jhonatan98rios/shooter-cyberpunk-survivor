import { Vector2 } from "three";
import { GANGS_AND_POLICE } from "../../config/enemies";
import type { CityMap } from "../types";
import { GARBAGE } from "./garbage";
import { ACCENTS, buildNeon } from "./neon";
import { parkedCars } from "./parking";
import { FENCES, FOOT_NAV, LOTS, NAV, onKerb, RING, SIDEWALK_W, START, VIEWS } from "./plan";
import { buildStreet } from "./street";

// The suburb: two parallel streets of low houses, for running over the roofs.
export const SUBURB: CityMap = {
  music: "/music/sixth-mass-extinction.m4a",
  lots: LOTS,
  props: GARBAGE,
  openLots: true,
  fences: FENCES,
  nav: NAV,
  footNav: FOOT_NAV,
  sidewalk: SIDEWALK_W,
  onKerb,
  parkedCars,
  start: START,
  foes: GANGS_AND_POLICE,
  views: VIEWS,
  // same direction as downtown, the shadow box fitted around everything inside the walls of this map
  keyLight: { zCentre: 0, position: [-442, 255, 187], shadowBox: { left: -132, right: 132, top: 120, bottom: -95, near: 360, far: 720 } },
  accents: ACCENTS,
  // the street is long, straight and narrow: from its end one sees the mist of every light behind the other
  mist: { color: 0xc98a5a, own: 0.15, strength: 0.55 },
  puddles: {
    area: { x0: -RING.outer.x, x1: RING.outer.x, z0: -RING.outer.z, z1: RING.outer.z },
    uniforms: { ringOuter: { value: new Vector2(RING.outer.x, RING.outer.z) }, ringInner: { value: new Vector2(RING.inner.x, RING.inner.z) } },
    declare: /* glsl */ `    uniform vec2 ringOuter;
    uniform vec2 ringInner;`,
    mask: /* glsl */ `      vec2 fromOuter = ringOuter - abs(p);
      vec2 fromInner = abs(p) - ringInner;
      float road = smoothstep(0.4, 1.0, min(min(fromOuter.x, fromOuter.y), max(fromInner.x, fromInner.y)));`,
  },
  buildStreet,
  buildNeon,
};
