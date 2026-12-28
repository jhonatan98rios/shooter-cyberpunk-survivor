import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { KERB_H, LAMP, LOT_Y, MARKINGS, STREET_COLORS as C } from "../../config/world";
import { rectFromCentre } from "../../core/collision";
import { radialTexture, shaftTexture } from "../../core/textures";
import { glowBoxes, NEON, type Glow, type LampHead } from "../../world/neon";
import { layPavement, pavementMaterial } from "../../world/pavement";
import {
  AVENUE_ASPHALT,
  AVENUES,
  AV2_Z,
  AV_HALF,
  BENDS,
  BEND_KERB_IN,
  BEND_KERB_OUT,
  BEND_X,
  BUILD_LINE,
  CONNECTOR_ASPHALT,
  CONNECTOR_X,
  CROSS_HALF,
  CROSS_LEN,
  FENCES,
  FENCE_H,
  JUNCTIONS,
  LANE_W,
  LOT_GROUNDS,
  MEDIANS,
  MEDIAN_HALF,
  NORTH_STUB_X,
  SIDEWALKS,
  SIDE_X,
  avenueSpans,
  bendPieces,
  bendPoint,
  nearJunction,
  type Bend,
} from "./plan";

// Geometry of the streets: asphalt, kerbs, sidewalks, median, markings, crosswalks, lamps, signals.
// Everything is built from a handful of boxes and a few InstancedMeshes.

type Box = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry?: number };

function mat(color: number, rough = 0.85, metal = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function instanced(geo: THREE.BufferGeometry, material: THREE.Material, items: Box[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(items.length, 1));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  items.forEach((b, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.ry ?? 0);
    p.set(b.x, b.y, b.z);
    s.set(b.sx, b.sy, b.sz);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Axis-aligned slab from x0..x1, z0..z1, standing on y = 0 with the given height.
function slab(group: THREE.Group, material: THREE.Material, x0: number, x1: number, z0: number, z1: number, h: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), material);
  mesh.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  group.add(mesh);
}

// Slab with a free outline, given as world [x, z] points in order.
function plate(group: THREE.Group, material: THREE.Material, outline: [number, number][], h: number) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
  geo.setIndex(Array.from({ length: geo.getAttribute("position").count }, (_, i) => i)); // mergeSlabs: like the boxes, which have one
  group.add(new THREE.Mesh(geo, material));
}

const ARC_STEPS = 16; // straight pieces of a round kerb
const arc = (b: Bend, r: number): [number, number][] =>
  Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
    const p = bendPoint(b, r, (i / ARC_STEPS) * (Math.PI / 2));
    return [p.x, p.z];
  });

function flat(group: THREE.Group, material: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  group.add(mesh);
}

// Joins the plain meshes added so far into one per material: about 30 draw calls become 3.
function mergeSlabs(group: THREE.Group) {
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const o of [...group.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    o.updateMatrix();
    byMaterial.set(o.material, [...(byMaterial.get(o.material) ?? []), o.geometry.applyMatrix4(o.matrix)]);
    group.remove(o);
  }
  for (const [material, geos] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

// shafts: the faint light cones under the lamps (see-through, so they cost pixels). lampGlow: strength of the
// light painted on the ground.
export function buildStreet({ shafts: withShafts = true, lampGlow = 1 } = {}): THREE.Group {
  const g = new THREE.Group();
  const asphaltM = mat(C.asphalt, C.asphaltRoughness); // dry asphalt: matte. Wet shine comes only from the puddles (world/puddles.ts)
  const sidewalkM = pavementMaterial(C.sidewalk, 0.9);
  const lotM = mat(C.lot, 0.95);

  // ---- Asphalt, sidewalks, median and lot ground: the rectangles come from plan.ts ----
  AVENUE_ASPHALT.forEach((r) => flat(g, asphaltM, r.x0, r.x1, r.z0, r.z1, 0));
  CONNECTOR_ASPHALT.forEach((r) => flat(g, asphaltM, r.x0, r.x1, r.z0, r.z1, 0.002));
  SIDEWALKS.forEach((r) => slab(g, sidewalkM, r.x0, r.x1, r.z0, r.z1, KERB_H));
  MEDIANS.forEach((r) => slab(g, sidewalkM, r.x0, r.x1, r.z0, r.z1, KERB_H));
  for (const b of BENDS) {
    plate(g, sidewalkM, [[b.x, b.z], ...arc(b, BEND_KERB_IN)], KERB_H);
    plate(g, sidewalkM, [[b.x + b.sx * BEND_KERB_OUT, b.z + b.sz * BEND_KERB_OUT], ...arc(b, BEND_KERB_OUT)], KERB_H);
    plate(g, sidewalkM, [...arc(b, BUILD_LINE - MEDIAN_HALF), ...arc(b, BUILD_LINE + MEDIAN_HALF).reverse()], KERB_H);
  }
  LOT_GROUNDS.forEach((r) => slab(g, lotM, r.x0, r.x1, r.z0, r.z1, LOT_Y));

  mergeSlabs(g);
  for (const o of g.children as THREE.Mesh[]) if (o.material === sidewalkM) layPavement(o.geometry);

  // ---- Markings ----
  const white: Box[] = [];
  const yellow: Box[] = [];
  const JUNCTION = MARKINGS.junctionClear;

  // lane dividers (dashed), parking edge (solid), median edge (yellow): none inside a junction zone
  const laneZ = MEDIAN_HALF + LANE_W; // 5.5
  const parkZ = MEDIAN_HALF + 2 * LANE_W; // 9
  const medianZ = MEDIAN_HALF + 0.25;
  const bendZ0 = BUILD_LINE; // the side avenues are straight between these
  const bendZ1 = AV2_Z - BUILD_LINE;
  for (const a of AVENUES) {
    for (let x = -BEND_X + MARKINGS.dashSpacing / 2; x < BEND_X; x += MARKINGS.dashSpacing) {
      if (nearJunction(a.z, x, JUNCTION)) continue;
      for (const s of [-1, 1]) white.push({ x, y: 0.02, z: a.z + s * laneZ, sx: MARKINGS.dashLength, sy: 0.02, sz: MARKINGS.lineWidth });
    }
    for (const [x0, x1] of avenueSpans(a.z, "any", JUNCTION)) {
      for (const s of [-1, 1]) {
        white.push({ x: (x0 + x1) / 2, y: 0.02, z: a.z + s * parkZ, sx: x1 - x0, sy: 0.02, sz: MARKINGS.lineWidth });
        yellow.push({ x: (x0 + x1) / 2, y: 0.02, z: a.z + s * medianZ, sx: x1 - x0, sy: 0.02, sz: 0.12 });
      }
    }
  }
  for (const s of [-1, 1]) {
    for (const xc of [-SIDE_X, SIDE_X]) {
      for (let z = bendZ0 + MARKINGS.dashSpacing / 2; z < bendZ1; z += MARKINGS.dashSpacing) white.push({ x: xc + s * laneZ, y: 0.02, z, sx: MARKINGS.lineWidth, sy: 0.02, sz: MARKINGS.dashLength });
      white.push({ x: xc + s * parkZ, y: 0.02, z: AV2_Z / 2, sx: MARKINGS.lineWidth, sy: 0.02, sz: bendZ1 - bendZ0 });
      yellow.push({ x: xc + s * medianZ, y: 0.02, z: AV2_Z / 2, sx: 0.12, sy: 0.02, sz: bendZ1 - bendZ0 });
    }
    for (const b of BENDS) {
      for (const p of bendPieces(b, BUILD_LINE + s * laneZ, MARKINGS.dashSpacing)) white.push({ ...p, y: 0.02, sx: MARKINGS.dashLength, sy: 0.02, sz: MARKINGS.lineWidth });
      for (const p of bendPieces(b, BUILD_LINE + s * parkZ, 1.5)) white.push({ ...p, y: 0.02, sx: p.len, sy: 0.02, sz: MARKINGS.lineWidth });
      for (const p of bendPieces(b, BUILD_LINE + s * medianZ, 1.5)) yellow.push({ ...p, y: 0.02, sx: p.len, sy: 0.02, sz: 0.12 });
    }
  }
  // connector centre lines (double dashes, yellow): from 24 m after one avenue axis to 24 m before the other
  const dashes = 19;
  for (const xc of CONNECTOR_X) {
    for (let k = 0; k <= dashes; k++) yellow.push({ x: xc, y: 0.02, z: 24 + (k * (AV2_Z - 48)) / dashes, sx: 0.15, sy: 0.02, sz: 3 });
  }
  for (let z = 24; z < CROSS_LEN - 3; z += 6) yellow.push({ x: NORTH_STUB_X, y: 0.02, z: -z, sx: 0.15, sy: 0.02, sz: 3 });
  for (const j of JUNCTIONS) {
    // zebra crosswalks across the avenue at 10.5 m from the connector axis, across the connector 15 m from the avenue axis
    for (const s of [-1, 1]) {
      for (let z = -AV_HALF + 0.75; z <= AV_HALF - 0.7; z += 1.1) white.push({ x: j.x + s * 10.5, y: 0.03, z: j.z + z, sx: 3, sy: 0.02, sz: 0.55 });
    }
    // stop lines (right-hand traffic: eastbound uses z > j.z)
    const lineZ = (MEDIAN_HALF + parkZ) / 2 + 0.2;
    white.push({ x: j.x - 14.5, y: 0.03, z: j.z + lineZ, sx: 0.5, sy: 0.02, sz: parkZ - MEDIAN_HALF });
    white.push({ x: j.x + 14.5, y: 0.03, z: j.z - lineZ, sx: 0.5, sy: 0.02, sz: parkZ - MEDIAN_HALF });
    for (const n of [-1, 1]) {
      if (!(n < 0 ? j.north : j.south)) continue;
      for (let x = -CROSS_HALF + 0.7; x <= CROSS_HALF - 0.6; x += 1.1) white.push({ x: j.x + x, y: 0.03, z: j.z + n * 15, sx: 0.55, sy: 0.02, sz: 3 });
      white.push({ x: j.x + n * (CROSS_HALF / 2), y: 0.03, z: j.z + n * 19.2, sx: CROSS_HALF - 0.4, sy: 0.02, sz: 0.5 });
    }
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  g.add(instanced(box, mat(C.white, 0.7), white));
  g.add(instanced(box, mat(C.yellow, 0.7), yellow));

  // ---- Street lamps: curb side of both sidewalks, staggered ----
  const poles: Box[] = [];
  const arms: Box[] = [];
  const heads: Box[] = [];
  const pools: Box[] = [];
  const lampPositions: { x: number; z: number }[] = [];
  const lampHeads: LampHead[] = [];
  const POLE_H = LAMP.poleHeight;
  for (const a of AVENUES) {
    for (const s of [-1, 1]) {
      const off = s > 0 ? LAMP.stagger : 0;
      for (let x = -LAMP.range; x <= LAMP.range; x += LAMP.spacing) {
        const lx = x + off;
        if (nearJunction(a.z, lx, LAMP.junctionClear) || Math.abs(lx) > BEND_X) continue;
        const pz = a.z + s * (AV_HALF + 0.9);
        poles.push({ x: lx, y: POLE_H / 2, z: pz, sx: 0.28, sy: POLE_H, sz: 0.28 });
        arms.push({ x: lx, y: POLE_H, z: pz - s * 1.3, sx: 0.12, sy: 0.12, sz: 2.6 });
        heads.push({ x: lx, y: POLE_H - 0.08, z: pz - s * 2.4, sx: 0.5, sy: 0.14, sz: 1.0 });
        pools.push({ x: lx, y: 0.045, z: pz - s * 3, sx: 1, sy: 1, sz: 1 });
        lampPositions.push({ x: lx, z: pz });
        lampHeads.push({ x: lx, y: POLE_H - 0.3, z: pz - s * 2.4 });
      }
    }
  }
  // streets along z: both kerbs, staggered, arm reaching over the roadway
  const crossLamp = (xc: number, s: number, lz: number, half: number = CROSS_HALF) => {
    const px = xc + s * (half + 0.9);
    poles.push({ x: px, y: POLE_H / 2, z: lz, sx: 0.28, sy: POLE_H, sz: 0.28 });
    arms.push({ x: px - s * 1.3, y: POLE_H, z: lz, sx: 2.6, sy: 0.12, sz: 0.12 });
    heads.push({ x: px - s * 2.4, y: POLE_H - 0.08, z: lz, sx: 1.0, sy: 0.14, sz: 0.5 });
    pools.push({ x: px - s * 3, y: 0.045, z: lz, sx: 1, sy: 1, sz: 1 });
    lampPositions.push({ x: px, z: lz });
    lampHeads.push({ x: px - s * 2.4, y: POLE_H - 0.3, z: lz });
  };
  for (const s of [-1, 1]) {
    const off = s > 0 ? LAMP.stagger : 0;
    for (const xc of CONNECTOR_X) {
      for (let z = LAMP.crossStart + off; z <= AV2_Z - LAMP.crossStart; z += LAMP.spacing) crossLamp(xc, s, z);
    }
    for (let z = LAMP.crossStart + off; z <= CROSS_LEN - LAMP.crossEndMargin; z += LAMP.spacing) crossLamp(NORTH_STUB_X, s, -z);
    for (const xc of [-SIDE_X, SIDE_X]) {
      for (let z = bendZ0 + LAMP.sideStart + off; z <= bendZ1; z += LAMP.spacing) crossLamp(xc, s, z, AV_HALF);
    }
  }
  // one in the middle of every bend, on the outer kerb
  for (const b of BENDS) {
    const at = (inward: number) => bendPoint(b, BEND_KERB_OUT + 0.9 - inward, Math.PI / 4);
    poles.push({ ...at(0), y: POLE_H / 2, sx: 0.28, sy: POLE_H, sz: 0.28 });
    arms.push({ ...at(1.3), y: POLE_H, sx: 0.12, sy: 0.12, sz: 2.6 });
    heads.push({ ...at(2.4), y: POLE_H - 0.08, sx: 0.5, sy: 0.14, sz: 1.0 });
    pools.push({ ...at(3), y: 0.045, sx: 1, sy: 1, sz: 1 });
    lampPositions.push({ x: at(0).x, z: at(0).z });
    lampHeads.push({ x: at(2.4).x, y: POLE_H - 0.3, z: at(2.4).z });
  }
  g.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(C.pole, 0.5, 0.6), poles));
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), arms));
  g.add(glowBoxes(heads.map((h) => ({ ...h, color: C.lampHead, gain: 3.5 })), box));
  // Soft glow on the ground under each head and a faint light shaft in the air. Real light comes from
  // the pooled SpotLights near the viewer (world/neon.ts); these two only sell the far lamps.
  const poolMat = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    color: LAMP.groundGlow.color,
    transparent: true,
    opacity: Math.min(1, LAMP.groundGlow.opacity * lampGlow),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolMesh = instanced(new THREE.PlaneGeometry(LAMP.groundGlow.size, LAMP.groundGlow.size).rotateX(-Math.PI / 2), poolMat, pools);
  poolMesh.receiveShadow = false;
  poolMesh.raycast = () => {}; // light effects are not solid: bullets pass through
  g.add(poolMesh);
  const SHAFT_H = POLE_H - 0.4;
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTexture(),
    color: LAMP.shaft.color,
    transparent: true,
    opacity: LAMP.shaft.opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true, // additive: back and front add up the same in one draw
  });
  const shafts = instanced(
    new THREE.ConeGeometry(LAMP.shaft.radius, SHAFT_H, 20, 1, true),
    shaftMat,
    lampHeads.map((h) => ({ x: h.x, y: h.y - SHAFT_H / 2, z: h.z, sx: 1, sy: 1, sz: 1 })),
  );
  shafts.receiveShadow = false;
  shafts.raycast = () => {};
  if (withShafts) g.add(shafts);

  // ---- Traffic signals: one pole per corner, a head facing each approach ----
  const sigPoles: Box[] = [];
  const sigBodies: Box[] = [];
  const sigGreen: Box[] = [];
  const sigRed: Box[] = [];
  for (const j of JUNCTIONS) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (!(sz < 0 ? j.north : j.south)) continue; // T-junctions: only the connector side
        const px = j.x + sx * (CROSS_HALF + 1);
        const pz = j.z + sz * (AV_HALF + 1);
        sigPoles.push({ x: px, y: 2.75, z: pz, sx: 0.22, sy: 5.5, sz: 0.22 });
        // head facing the avenue approach (towards +sx)
        sigBodies.push({ x: px + sx * 0.3, y: 5.0, z: pz, sx: 0.4, sy: 1.1, sz: 0.5 });
        sigGreen.push({ x: px + sx * 0.52, y: 4.7, z: pz, sx: 0.05, sy: 0.3, sz: 0.3 });
        // head facing the connector approach (towards +sz)
        sigBodies.push({ x: px, y: 5.0, z: pz + sz * 0.3, sx: 0.5, sy: 1.1, sz: 0.4 });
        sigRed.push({ x: px, y: 5.3, z: pz + sz * 0.52, sx: 0.3, sy: 0.3, sz: 0.05 });
      }
    }
  }
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), sigPoles));
  g.add(instanced(box, mat(0x14161b, 0.6), sigBodies));
  g.add(glowBoxes(sigGreen.map((b) => ({ ...b, color: C.green, gain: 4 })), box));
  g.add(glowBoxes(sigRed.map((b) => ({ ...b, color: C.red, gain: 4 })), box));

  // ---- Fences: dark panels with a neon cap, closing the gaps between buildings ----
  const fencePanels: Box[] = [];
  const fenceCaps: Glow[] = [];
  FENCES.forEach(({ drawn }, i) => drawn.forEach((f) => {
    fencePanels.push({ x: f.x, y: FENCE_H / 2, z: f.z, sx: f.sx, sy: FENCE_H, sz: f.sz });
    fenceCaps.push({ x: f.x, y: FENCE_H + 0.1, z: f.z, sx: f.sx + 0.1, sy: 0.2, sz: f.sz + 0.1, color: NEON[(i + 1) % 3 === 0 ? 0 : (i % 2) + 1], gain: 3 });
  }));
  const fencePanelMesh = instanced(box, mat(C.fence, 0.7, 0.4), fencePanels);
  fencePanelMesh.castShadow = true;
  g.add(fencePanelMesh);
  g.add(glowBoxes(fenceCaps, box));

  g.userData.lampPositions = lampPositions;
  g.userData.lampHeads = lampHeads;
  g.userData.poles = [...poles, ...sigPoles].map((p) => rectFromCentre(p.x, p.z, p.sx, p.sz)); // lamp and signal posts, for the cars
  return g;
}
