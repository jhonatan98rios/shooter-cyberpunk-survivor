import * as THREE from "three";
import { LAMP, MARKINGS, STREET_COLORS as C } from "../../config/world";
import { rectFromCentre } from "../../core/collision";
import { glowBoxes, type LampHead } from "../../world/neon";
import { flat, instanced, mat, type Box } from "../build";
import type { House, Street } from "../types";
import { EAST, EDGE_Z, FENCES, HOUSE_LINE, HOUSES, LENGTH, MANSION, STREET_HALF, WALL_H, WEST } from "./plan";

// Everything there is to see in the suburb. The houses are plain blocks until their models are made.

const HOUSE = 0x9a9da6; // plain grey: only their outline and the light on them tell them apart
const BOSS = 0xd2cabb; // paler: it stands out at the end of the street
const LINE = 0.01; // m above the asphalt

export function buildStreet(): Street {
  const g = new THREE.Group();
  const asphalt = mat(C.asphalt, C.asphaltRoughness);
  const sidewalk = mat(C.sidewalk, 0.9);
  const lot = mat(C.lot, 0.95);
  flat(g, asphalt, -LENGTH, LENGTH, -STREET_HALF, STREET_HALF, 0);
  flat(g, sidewalk, WEST, -LENGTH, -STREET_HALF, STREET_HALF, 0);
  flat(g, sidewalk, LENGTH, EAST, -STREET_HALF, STREET_HALF, 0); // the forecourt of the big house
  for (const s of [-1, 1]) {
    const strip = (material: THREE.Material, a: number, b: number) => flat(g, material, WEST, EAST, Math.min(s * a, s * b), Math.max(s * a, s * b), 0);
    strip(sidewalk, STREET_HALF, HOUSE_LINE);
    strip(lot, HOUSE_LINE, EDGE_Z);
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  const dashes: Box[] = [];
  for (let x = -LENGTH + MARKINGS.dashSpacing / 2; x < LENGTH; x += MARKINGS.dashSpacing) dashes.push({ x, y: LINE, z: 0, sx: MARKINGS.dashLength, sy: 0.02, sz: MARKINGS.lineWidth });
  g.add(instanced(box, mat(C.yellow, 0.7), dashes));

  const standing = (houses: readonly House[]) => houses.map((h) => ({ ...h, y: h.h / 2, sy: h.h }));
  const blocks = [
    instanced(box, mat(HOUSE, 0.9), standing(HOUSES)),
    instanced(box, mat(BOSS, 0.9), standing(MANSION)),
    instanced(box, mat(C.sidewalk, 0.9), FENCES.map((f) => ({ ...f, y: WALL_H / 2, sy: WALL_H }))),
  ];
  for (const mesh of blocks) mesh.castShadow = true;
  g.add(...blocks);

  // lamps on the outer edge of both sidewalks, staggered, the arm over the street
  const poles: Box[] = [];
  const arms: Box[] = [];
  const heads: Box[] = [];
  const lampHeads: LampHead[] = [];
  const H = LAMP.poleHeight;
  for (const s of [-1, 1]) {
    for (let x = -LENGTH + 8 + (s > 0 ? LAMP.stagger : 0); x < LENGTH; x += LAMP.spacing) {
      const z = s * (STREET_HALF + 0.9);
      poles.push({ x, y: H / 2, z, sx: 0.28, sy: H, sz: 0.28 });
      arms.push({ x, y: H, z: z - s * 1.3, sx: 0.12, sy: 0.12, sz: 2.6 });
      heads.push({ x, y: H - 0.08, z: z - s * 2.4, sx: 0.5, sy: 0.14, sz: 1 });
      lampHeads.push({ x, y: H - 0.3, z: z - s * 2.4 });
    }
  }
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), [...poles, ...arms]));
  g.add(glowBoxes(heads.map((h) => ({ ...h, color: C.lampHead, gain: 3.5 })), box));

  return { group: g, lampHeads, poles: poles.map((p) => rectFromCentre(p.x, p.z, p.sx, p.sz)) };
}
