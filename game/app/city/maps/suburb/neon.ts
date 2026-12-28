import * as THREE from "three";
import { KERB_H } from "../../config/world";
import { mulberry32 } from "../../core/math";
import { glowBoxes, type Glow, type LedRun, type NeonPoint } from "../../world/neon";
import type { Accent } from "../../world/lighting";
import { shapeOf } from "../lot";
import type { Neon } from "../types";
import { CROSSING, EDGE_Z, EAST, END_X, FENCES, FRONT_X, FRONTS, HOUSE_LINE, HOUSING_BLOCK, LANES, LOTS, MANSION_X, RING, SIDES, spans, STREET_HALF, STREET_Z, WALL_H, WEST, YARDS_Z } from "./plan";
import { STRINGS } from "./strings";

// The coloured light of the suburb: as much of it as downtown has, in worn colours. Amber, sick green and red do most
// of the work, a few cold ones keep it from turning brown. The houses have only the lamp at
// their door: the light comes from the kerbs, the strings over the street, the yards behind and lights next to each front.

export const WORN = { amber: 0xffa02a, green: 0x8dff4a, red: 0xff3a2e, pink: 0xff2a8a, cyan: 0x2ad4ff } as const;
const STREET = [WORN.amber, WORN.green, WORN.red, WORN.amber, WORN.cyan, WORN.pink];

// Quality tiers with two of them take the first and the third: one at each end.
export const ACCENTS: Accent[] = [
  { color: WORN.red, intensity: 420, range: 60, position: [-FRONT_X - 4, 9, -9] }, // on the house of the drug boss
  { color: WORN.pink, intensity: 500, range: 90, position: [48, 9, -STREET_Z + 4] },
  { color: WORN.amber, intensity: 700, range: 80, position: [FRONT_X - 5, 14, 4] }, // on the housing block
  { color: WORN.green, intensity: 500, range: 90, position: [-40, 9, STREET_Z - 4] },
];

const OUT = 4; // m in front of a house: over the kerb. Closer they would burn out the pale walls, farther out they would light the narrow street from both sides at once
const WING_OUT = 3; // m in front of the wings of the housing block
const SIGN_OUT = 6; // m, the same for the market and the workshop
const RUN = 18; // m of one colour of the kerb line
const YARD_LAMP = { every: 18, height: 2.6 }; // m

export function buildNeon(): Neon {
  const items: Glow[] = [];
  const points: NeonPoint[] = [];
  const leds: LedRun[] = [];
  const rng = mulberry32(4409);
  const pick = () => STREET[Math.floor(rng() * STREET.length)];

  // In front of every building on a street, like the shopfronts downtown. It goes dark with the building.
  for (const { lot, x, z: street, side, bright } of FRONTS) {
    const s = SIDES[side];
    const l = LOTS[lot];
    const z = street + s * (HOUSE_LINE - OUT);
    if (l.asset === "grocery") {
      // it has signs of its own; this is their light on the street
      const near = l.line - s * 1.5;
      points.push({ x: l.c - 4, y: 3.4, z: near, color: WORN.cyan, lot }, { x: l.c + 5, y: 5, z: near, color: WORN.pink, lot });
      points.push({ x: l.c - 6, y: 6.8, z: l.line + s * 9, color: WORN.amber, lot }); // on the roof, which is dark otherwise
      continue;
    }
    if (l.asset === "market_01" || l.asset === "workshop_01") {
      // farther out: their signs reach over the sidewalk, and light close to them would wipe out the words
      points.push({ x, y: 4.6, z: street + s * (HOUSE_LINE - SIGN_OUT), color: l.asset === "market_01" ? WORN.green : WORN.amber, lot });
      continue;
    }
    points.push({ x, y: 2.6, z, color: pick(), lot });
    if (bright) points.push({ x: x + (rng() - 0.5) * 6, y: 6.5, z, color: pick(), lot }); // a second one, as high as a roof
  }
  // The housing block: at both wings, and down in the yard between them.
  for (const s of SIDES) {
    points.push({ x: FRONT_X - WING_OUT, y: 4, z: s * 31, color: s < 0 ? WORN.green : WORN.cyan, lot: HOUSING_BLOCK }, { x: FRONT_X - WING_OUT, y: 12, z: s * 26, color: s < 0 ? WORN.pink : WORN.amber, lot: HOUSING_BLOCK });
    points.push({ x: FRONT_X + 5, y: 5, z: s * 10, color: s < 0 ? WORN.amber : WORN.red, lot: HOUSING_BLOCK });
    leds.push({ x: FRONT_X + 3, z: s * 9, color: WORN.amber });
    items.push({ x: FRONT_X + 5, y: 0.22, z: s * 19.6, sx: 9, sy: 0.08, sz: 0.12, color: WORN.amber, gain: 3 });
  }

  // Kerb lines on both sides of the streets, in runs of changing colour.
  let n = 0;
  for (const street of SIDES.map((s) => s * STREET_Z)) {
    for (const [x0, x1] of spans(CROSSING.clear)) {
      for (let x = x0; x < x1 - 1; x += RUN, n++) {
        const len = Math.min(RUN, x1 - x);
        for (const s of SIDES) {
          const color = STREET[(n * 2 + (s > 0 ? 3 : 0)) % STREET.length];
          items.push({ x: x + len / 2, y: KERB_H + 0.03, z: street + s * (STREET_HALF + 0.06), sx: len - 1.2, sy: 0.06, sz: 0.1, color, gain: 2.4 });
          leds.push({ x: x + len / 2, z: street + s * STREET_HALF, color });
        }
      }
    }
  }
  // The same around both ends: the outer kerb with its corners, and the inner one.
  for (const s of SIDES) {
    for (const [off, half] of [[STREET_HALF + 0.06, RING.outer.z], [-STREET_HALF - 0.06, RING.inner.z]]) {
      const runs = Math.round((2 * half) / RUN);
      const len = (2 * half) / runs;
      for (let k = 0; k < runs; k++, n++) {
        const color = STREET[(n * 2) % STREET.length];
        const z = -half + (k + 0.5) * len;
        items.push({ x: s * (END_X + off), y: KERB_H + 0.03, z, sx: 0.1, sy: 0.06, sz: len - 1.2, color, gain: 2.4 });
        leds.push({ x: s * (END_X + off), z, color });
      }
    }
  }

  // The house of the drug boss: red lines that lead to its gate, and light in the yard and on the wings.
  const mansion = LOTS.findIndex((l) => l.asset === "mansion_01");
  const kerb = -RING.outer.x;
  for (const s of SIDES) {
    items.push({ x: (MANSION_X + kerb) / 2, y: KERB_H + 0.04, z: s * 4.6, sx: kerb - MANSION_X - 0.8, sy: 0.08, sz: 0.12, color: WORN.red, gain: 3 });
    leds.push({ x: kerb - 4, z: s * 5, color: WORN.red }, { x: kerb - 11, z: s * 4, color: WORN.red });
    points.push({ x: MANSION_X + 4, y: 4.4, z: s * 2.4, color: s > 0 ? WORN.red : WORN.amber, lot: mansion }); // on the jaguars
    points.push({ x: MANSION_X + OUT, y: 2.6, z: s * 11, color: WORN.amber, lot: mansion });
  }
  points.push({ x: MANSION_X - 4.5, y: 4.8, z: 0, color: WORN.red, lot: mansion }, { x: MANSION_X - 19, y: 9, z: 5, color: WORN.cyan, lot: mansion }); // in the yard, and at the pool on the roof

  // The lanes through the block: a light over each mouth, and one in the middle.
  LANES.forEach((x, k) => {
    for (const z of [-RING.inner.z + 2, 0, RING.inner.z - 2]) {
      const color = STREET[(k * 2 + (z ? 0 : 1)) % STREET.length];
      items.push({ x, y: 3.6, z, sx: 4.2, sy: 0.08, sz: 0.08, color, gain: 3 });
      points.push({ x, y: 3.2, z, color, lot: -1 });
      leds.push({ x, z, color });
    }
  });

  // Low lights in the yards between the rows and along the wall.
  const taken = LOTS.flatMap(shapeOf);
  YARDS_Z.forEach((z, i) => {
    const lane = z === 0;
    const reach = lane ? RING.inner.x - 12 : FRONT_X - 6;
    for (let x = -reach, k = 0; x < reach; x += YARD_LAMP.every * (lane ? 1 : 2), k++) {
      if (lane && LANES.some((l) => Math.abs(l - x) < 5)) continue;
      const at = { x: x + (i % 2) * YARD_LAMP.every, z };
      if (Math.abs(z) > EDGE_Z - 4) at.z = Math.sign(z) * (EDGE_Z - 1.2);
      if (taken.some((r) => at.x > r.x0 - 0.5 && at.x < r.x1 + 0.5 && at.z > r.z0 - 0.5 && at.z < r.z1 + 0.5)) continue; // inside a deep building
      const color = STREET[(k * 5 + i) % STREET.length];
      items.push({ ...at, y: YARD_LAMP.height, sx: 0.12, sy: 0.7, sz: 0.12, color, gain: 3 });
      points.push({ ...at, y: YARD_LAMP.height + 0.6, color, lot: -1 });
    }
  });

  // A cap of light on the wall around everything.
  FENCES.forEach(({ x, z, sx, sz }) => {
    const alongX = sx > sz;
    const [from, to] = alongX ? [WEST, EAST] : [-EDGE_Z, EDGE_Z];
    const run = (to - from) / Math.round((to - from) / 27);
    for (let a = from, k = 0; a < to - 1; a += run, k++) {
      const mid = a + run / 2;
      items.push({ x: alongX ? mid : x, y: WALL_H + 0.08, z: alongX ? z : mid, sx: alongX ? run - 0.4 : 0.2, sy: 0.12, sz: alongX ? 0.2 : run - 0.4, color: STREET[(k * 2) % STREET.length], gain: 2.4 });
    }
  });

  // The strings of bulbs colour the mist below them.
  for (const s of STRINGS) leds.push({ x: (s.from.x + s.to.x) / 2, z: (s.from.z + s.to.z) / 2, color: s.color });

  const group = new THREE.Group();
  group.add(glowBoxes(items, new THREE.BoxGeometry(1, 1, 1)));
  return { group, points, leds };
}
