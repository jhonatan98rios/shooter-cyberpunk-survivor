import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LAMP } from "../../config/world";
import { mulberry32 } from "../../core/math";
import { glowBoxes, type Glow } from "../../world/neon";
import { mat } from "../build";
import { HOUSE_LINE, HOUSES, LOTS, SIDES, STREET_LAMPS, STREET_Z } from "./plan";

// Strings of light bulbs over the streets, from one lamp post to the one across, in front of every shop and grocery.

const HANG = 7.6; // m high, where they are tied to the posts
const SAG = 1.5; // m
const EVERY = 0.75; // m between two bulbs
const BULB = 0.13; // m
const COLORS = [0xffa02a, 0xffa02a, 0xff3a2e, 0x8dff4a];

type P = { x: number; z: number };
export type LightString = { from: P; to: P; color: number }; // color: most of its bulbs

const near = (posts: readonly P[], x: number) => posts.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));

// street, side: places in SIDES, the street it is on and the side of it
const shops = [
  ...HOUSES.filter((h) => h.kind === "shop").map((h) => ({ x: h.x, street: h.z < 0 ? 0 : 1, side: Math.abs(h.z) > STREET_Z === h.z > 0 ? 1 : 0 })),
  ...LOTS.flatMap((l) => SIDES.flatMap((s, k) => (l.line === s * (STREET_Z + HOUSE_LINE) ? [{ x: l.c, street: k, side: k }] : []))),
];

export const STRINGS: LightString[] = shops.flatMap(({ x, street, side }, i) => {
  const from = near(STREET_LAMPS[street][side], x);
  return SIDES.flatMap((way) => {
    const to = near(STREET_LAMPS[street][1 - side], from.x + way * LAMP.stagger);
    return Math.abs(to.x - from.x) > LAMP.stagger + 1 ? [] : [{ from, to, color: COLORS[i % COLORS.length] }]; // none at the end of the street
  });
});

// Height of a string, k from 0 to 1 along it.
export const hang = (k: number) => HANG - SAG * 4 * k * (1 - k);

export function buildStrings(): THREE.Group {
  const rng = mulberry32(617);
  const bulbs: Glow[] = [];
  const cables: THREE.BufferGeometry[] = [];
  for (const { from, to, color } of STRINGS) {
    const at = (k: number) => new THREE.Vector3(from.x + (to.x - from.x) * k, hang(k), from.z + (to.z - from.z) * k);
    cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8))), 16, 0.02, 4));
    const n = Math.floor(Math.hypot(to.x - from.x, to.z - from.z) / EVERY);
    for (let i = 1; i < n; i++) {
      const p = at(i / n);
      const c = rng();
      if (c < 0.08) continue; // some are gone
      bulbs.push({ x: p.x, y: p.y - 0.09, z: p.z, sx: BULB, sy: BULB * 1.3, sz: BULB, color: c < 0.75 ? color : COLORS[Math.floor(rng() * COLORS.length)], gain: 3.2 });
    }
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mergeGeometries(cables), mat(0x14161b, 0.8)), glowBoxes(bulbs, new THREE.BoxGeometry(1, 1, 1)));
  for (const o of group.children) o.raycast = () => {}; // bullets do not stop at them
  return group;
}
