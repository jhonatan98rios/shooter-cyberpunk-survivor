import * as THREE from "three";
import { KERB_H } from "../../config/world";
import { mulberry32 } from "../../core/math";
import { glowBoxes, type Glow, type LedRun, type NeonPoint } from "../../world/neon";
import type { Accent } from "../../world/lighting";
import type { Neon } from "../types";
import { CROSSING, EDGE_Z, EAST, FENCES, HOUSE_LINE, HOUSES, LENGTH, MANSION, spans, STREET_HALF, WALL_H, WEST, YARD_Z } from "./plan";
import { STRINGS } from "./strings";

// The coloured light of the suburb: as much of it as downtown has, in worn colours. Amber, sick green and red do most
// of the work, a few cold ones keep it from turning brown. The houses are plain blocks for now, so nothing glows on
// them: the light comes from the kerbs, the strings over the street, the yards behind and lights next to each front.

export const WORN = { amber: 0xffa02a, green: 0x8dff4a, red: 0xff3a2e, pink: 0xff2a8a, cyan: 0x2ad4ff } as const;
const STREET = [WORN.amber, WORN.green, WORN.red, WORN.amber, WORN.cyan, WORN.pink];

// Quality tiers with two of them take the first and the third: one at each place.
export const ACCENTS: Accent[] = [
  { color: WORN.red, intensity: 420, range: 60, position: [LENGTH - 4, 9, -9] }, // on the house of the boss
  { color: WORN.pink, intensity: 500, range: 90, position: [-68, 9, 4] },
  { color: WORN.green, intensity: 500, range: 90, position: [18, 9, -4] },
  { color: WORN.amber, intensity: 420, range: 60, position: [LENGTH - 4, 9, 9] },
];

const OUT = 3; // m in front of a house: over the sidewalk. Farther out they would light the narrow street from both sides at once
const RUN = 18; // m of one colour of the kerb line
const YARD_LAMP = { every: 18, height: 2.6 }; // m

export function buildNeon(): Neon {
  const items: Glow[] = [];
  const points: NeonPoint[] = [];
  const leds: LedRun[] = [];
  const rng = mulberry32(4409);
  const pick = () => STREET[Math.floor(rng() * STREET.length)];

  // In front of every house on the street, like the shopfronts downtown. It goes dark with the house.
  HOUSES.forEach((h, lot) => {
    const front = Math.abs(h.z) - h.sz / 2;
    if (Math.abs(h.x) > LENGTH || front > HOUSE_LINE + 0.1) return;
    const s = Math.sign(h.z);
    const at = (x: number, y: number) => points.push({ x, y, z: s * (HOUSE_LINE - OUT), color: pick(), lot });
    at(h.x, 3.4);
    if (h.h > 6) at(h.x + (rng() - 0.5) * h.sx * 0.6, h.h); // shops have a second one, as high as their roof
  });

  // Kerb lines on both sides, in runs of changing colour.
  let n = 0;
  for (const [x0, x1] of spans(CROSSING.clear)) {
    for (let x = x0; x < x1 - 1; x += RUN, n++) {
      const len = Math.min(RUN, x1 - x);
      for (const s of [-1, 1]) {
        const color = STREET[(n * 2 + (s > 0 ? 3 : 0)) % STREET.length];
        items.push({ x: x + len / 2, y: KERB_H + 0.03, z: s * (STREET_HALF + 0.06), sx: len - 1.2, sy: 0.06, sz: 0.1, color, gain: 2.4 });
        leds.push({ x: x + len / 2, z: s * STREET_HALF, color });
      }
    }
  }

  // The forecourt of the big house: red lines that lead to it, and one along its foot.
  const main = MANSION[0];
  const face = main.x - main.sx / 2;
  for (const s of [-1, 1]) {
    const long = face - LENGTH;
    items.push({ x: LENGTH + long / 2, y: KERB_H + 0.04, z: s * 6.4, sx: long - 0.6, sy: 0.08, sz: 0.12, color: WORN.red, gain: 3 });
    leds.push({ x: LENGTH + 4, z: s * 5, color: WORN.red }, { x: LENGTH + 11, z: s * 4, color: WORN.red });
    points.push({ x: face - 4.5, y: 4.2, z: s * 4, color: s > 0 ? WORN.red : WORN.amber, lot: HOUSES.length });
  }
  items.push({ x: face - 0.2, y: KERB_H + 0.05, z: 0, sx: 0.12, sy: 0.1, sz: 12.4, color: WORN.amber, gain: 3 });

  // Low lights in the yards between the two rows and behind the second one.
  for (const s of [-1, 1]) {
    for (let x = -LENGTH + 10, k = 0; x < LENGTH; x += YARD_LAMP.every, k++) {
      const z = s * (k % 2 ? YARD_Z : EDGE_Z - 1.2);
      const color = STREET[(k * 5 + (s > 0 ? 1 : 0)) % STREET.length];
      items.push({ x, y: YARD_LAMP.height, z, sx: 0.12, sy: 0.7, sz: 0.12, color, gain: 3 });
      points.push({ x, y: YARD_LAMP.height + 0.6, z, color, lot: -1 });
    }
  }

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
  for (const s of STRINGS) leds.push({ x: (s.from.x + s.to.x) / 2, z: 0, color: s.color });

  const group = new THREE.Group();
  group.add(glowBoxes(items, new THREE.BoxGeometry(1, 1, 1)));
  return { group, points, leds };
}
