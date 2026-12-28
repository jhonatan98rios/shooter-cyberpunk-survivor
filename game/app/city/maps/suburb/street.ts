import * as THREE from "three";
import { KERB_H, MARKINGS, STREET_COLORS as C } from "../../config/world";
import { rectFromCentre } from "../../core/collision";
import { addLamps, faultyLamps, lampAlongX, lampAlongZ, noLamps } from "../../world/lamps";
import { glowBoxes } from "../../world/neon";
import { layPavement, pavementMaterial } from "../../world/pavement";
import { flat, instanced, mat, type Box } from "../build";
import type { House, Houses, Street } from "../types";
import { asphaltStrip, asphaltTexture } from "./asphalt";
import { CROSSING, CROSSINGS, EAST, EDGE_Z, END_X, FENCES, HOUSES, LAMP_SPOTS, MANSION, PAVED, RING, SIDES, spans, STREET_HALF, STREET_Z, WALL_H, WEST } from "./plan";
import { buildStrings } from "./strings";

// Everything solid there is to see in the suburb. The houses are plain blocks until their models are made; the groceries and the housing block come from world/lots.ts.

const HOUSE = 0x9a9da6; // plain grey: only their outline and the light on them tell them apart
const GONE = 500; // m under the ground
const BOSS = 0xd2cabb; // paler: it stands out at the end of the street
const FAULTY = [3, 8, 14, 21, 27]; // lamps, by their place in LAMP_SPOTS
const BEACON = { height: 3.4, color: 0xffa02a, gain: 4, rate: 1.1, off: 0.06 }; // m; 1/s; light left between two flashes

export function buildStreet(look: { shafts: boolean; lampGlow: number }): Street {
  const g = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);

  // ---- Ground ----
  const asphalt = mat(C.asphalt, C.asphaltRoughness);
  asphalt.map = asphaltTexture(2 * STREET_HALF);
  for (const s of SIDES) {
    g.add(asphaltStrip(asphalt, 2 * STREET_HALF, 2 * RING.outer.x, 0, s * STREET_Z, false));
    g.add(asphaltStrip(asphalt, 2 * STREET_HALF, 2 * RING.inner.z, s * END_X, 0, true));
  }
  const pavement = pavementMaterial(C.sidewalk, 0.9);
  for (const { x0, x1, z0, z1 } of PAVED) {
    const geo = new THREE.BoxGeometry(x1 - x0, KERB_H, z1 - z0).translate((x0 + x1) / 2, KERB_H / 2, (z0 + z1) / 2);
    layPavement(geo);
    const mesh = new THREE.Mesh(geo, pavement);
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  const lot = mat(C.lot, 0.95);
  for (const s of SIDES) flat(g, lot, WEST, EAST, Math.min(s * RING.outer.z, s * EDGE_Z), Math.max(s * RING.outer.z, s * EDGE_Z), 0);
  flat(g, lot, -RING.inner.x, RING.inner.x, -RING.inner.z, RING.inner.z, 0);

  // ---- Markings ----
  const white: Box[] = [];
  const yellow: Box[] = [];
  const line = 0.02; // m above the asphalt
  for (const street of SIDES.map((s) => s * STREET_Z)) {
    for (const [x0, x1] of spans(CROSSING.stop + 1)) {
      for (let x = x0 + MARKINGS.dashLength; x < x1 - MARKINGS.dashLength; x += MARKINGS.dashSpacing) yellow.push({ x, y: line, z: street, sx: MARKINGS.dashLength, sy: 0.02, sz: MARKINGS.lineWidth });
      for (const s of SIDES) white.push({ x: (x0 + x1) / 2, y: line, z: street + s * (STREET_HALF - 2.4), sx: x1 - x0, sy: 0.02, sz: MARKINGS.lineWidth }); // the edge of the parking strip
    }
    for (const x of CROSSINGS) {
      for (let z = -STREET_HALF + 0.7; z <= STREET_HALF - 0.6; z += 1.1) white.push({ x, y: line, z: street + z, sx: 2 * CROSSING.half, sy: 0.02, sz: 0.55 });
      for (const s of SIDES) white.push({ x: x - s * CROSSING.stop, y: line, z: street + s * (STREET_HALF / 2), sx: 0.5, sy: 0.02, sz: STREET_HALF - 0.4 });
    }
  }
  for (const x of SIDES.map((s) => s * END_X)) {
    for (let z = -RING.inner.z + MARKINGS.dashLength / 2; z < RING.inner.z; z += MARKINGS.dashSpacing) yellow.push({ x, y: line, z, sx: MARKINGS.lineWidth, sy: 0.02, sz: MARKINGS.dashLength });
  }
  g.add(instanced(box, mat(C.white, 0.7), white));
  g.add(instanced(box, mat(C.yellow, 0.7), yellow));

  // ---- Houses and the wall around them ----
  const standing = (houses: readonly House[]) => houses.map((h) => ({ ...h, y: h.h / 2, sy: h.h }));
  const plain = instanced(box, mat(HOUSE, 0.9), standing(HOUSES));
  const mansion = instanced(box, mat(BOSS, 0.9), standing(MANSION));
  const blocks = [
    plain,
    mansion,
    instanced(box, mat(C.sidewalk, 0.9), FENCES.map((f) => ({ ...f, y: WALL_H / 2, sy: WALL_H }))),
  ];
  for (const mesh of blocks) mesh.castShadow = true;
  g.add(...blocks);
  const drawn = (i: number): [THREE.InstancedMesh, number] => (i < HOUSES.length ? [plain, i] : [mansion, i - HOUSES.length]);
  const houses: Houses = {
    // far below the ground: with no size at all it would break the rays of the bullets
    setGone(i, gone) {
      const [mesh, at] = drawn(i);
      const m = new THREE.Matrix4();
      mesh.getMatrixAt(at, m);
      const h = i < HOUSES.length ? HOUSES[i].h : MANSION[at].h;
      m.elements[13] = h / 2 - (gone ? GONE : 0);
      mesh.setMatrixAt(at, m);
      mesh.instanceMatrix.needsUpdate = true;
    },
    material: (i) => drawn(i)[0].material as THREE.Material,
  };

  // ---- Lamps, a few of them about to give up, and the strings of bulbs between them ----
  const lamps = noLamps();
  for (const { x, z, axis, toRoad } of LAMP_SPOTS) (axis === "x" ? lampAlongX : lampAlongZ)(lamps, x, z, toRoad);
  const flicker = faultyLamps(addLamps(g, box, lamps, look), lamps.lampHeads, FAULTY);
  g.add(buildStrings());

  // ---- Flashing beacons at the crossings ----
  const posts: Box[] = [];
  const lights: Box[] = [];
  for (const { x, street } of CROSSINGS.flatMap((c) => SIDES.map((s) => ({ x: c, street: s * STREET_Z })))) {
    for (const s of SIDES) {
      const at = { x: x + s * (CROSSING.half + 0.7), z: street + s * (STREET_HALF + 0.5) };
      posts.push({ ...at, y: BEACON.height / 2, sx: 0.14, sy: BEACON.height, sz: 0.14 });
      lights.push({ ...at, y: BEACON.height + 0.16, sx: 0.34, sy: 0.34, sz: 0.34 });
    }
  }
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), posts));
  const beacons = glowBoxes(lights.map((b) => ({ ...b, color: BEACON.color, gain: BEACON.gain })), box);
  g.add(beacons);
  const lit = new THREE.Color();
  beacons.getColorAt(0, lit);
  const dark = lit.clone().multiplyScalar(BEACON.off);
  let phase = -1;

  return {
    group: g,
    houses,
    lampHeads: lamps.lampHeads,
    poles: [...lamps.poles, ...posts].map((p) => rectFromCentre(p.x, p.z, p.sx, p.sz)),
    update(t) {
      const now = Math.floor(t * BEACON.rate * 2) % 2;
      if (now !== phase) {
        phase = now;
        lights.forEach((_, i) => beacons.setColorAt(i, i % 2 === now ? lit : dark)); // the two of a crossing take turns
        beacons.instanceColor!.needsUpdate = true;
      }
      return flicker(t);
    },
  };
}
