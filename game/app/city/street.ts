import * as THREE from "three";
import { glowBoxes, NEON, type Glow, type LampHead } from "./neon";
import { LAMP, MARKINGS, STREET_COLORS as C } from "./config/world";
import { radialTexture, shaftTexture } from "./core/textures";
import {
  AV_HALF,
  AVENUE_HALF_LEN,
  BUILD_LINE,
  CROSS_HALF,
  CROSS_END,
  CROSS_LEN,
  CROSS_LINE,
  FENCES,
  FENCE_H,
  KERB_H,
  LANE_W,
  LOT_GROUND_DEPTH,
  LOT_Y,
  MEDIAN_HALF,
} from "./plan";

// Geometry of the avenue: asphalt, kerbs, sidewalks, median, markings, crosswalks, lamps, signals.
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

function flat(group: THREE.Group, material: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildStreet(): THREE.Group {
  const g = new THREE.Group();
  const asphaltM = mat(C.asphalt, C.asphaltRoughness); // dry asphalt: matte. Wet shine comes only from the puddles (world/puddles.ts)
  const sidewalkM = mat(C.sidewalk, 0.9);
  const lotM = mat(C.lot, 0.95);

  // ---- Asphalt: avenue + cross street ----
  flat(g, asphaltM, -AVENUE_HALF_LEN, AVENUE_HALF_LEN, -AV_HALF, AV_HALF, 0);
  flat(g, asphaltM, -CROSS_HALF, CROSS_HALF, -CROSS_LEN, CROSS_LEN, 0.002);

  // ---- Lot ground, sidewalks and kerbs, one quadrant at a time ----
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const xa = sx > 0 ? CROSS_HALF : -AVENUE_HALF_LEN;
      const xb = sx > 0 ? AVENUE_HALF_LEN : -CROSS_HALF;
      // sidewalk along the avenue
      const za = sz > 0 ? AV_HALF : -BUILD_LINE;
      const zb = sz > 0 ? BUILD_LINE : -AV_HALF;
      slab(g, sidewalkM, xa, xb, za, zb, KERB_H);
      // sidewalk along the cross street (from the building line outward)
      const cxa = sx > 0 ? CROSS_HALF : -CROSS_LINE;
      const cxb = sx > 0 ? CROSS_LINE : -CROSS_HALF;
      const cza = sz > 0 ? BUILD_LINE : -CROSS_END;
      const czb = sz > 0 ? CROSS_END : -BUILD_LINE;
      slab(g, sidewalkM, cxa, cxb, cza, czb, KERB_H);
      // lot ground behind the sidewalk (where the buildings stand)
      const lxa = sx > 0 ? CROSS_LINE : -AVENUE_HALF_LEN;
      const lxb = sx > 0 ? AVENUE_HALF_LEN : -CROSS_LINE;
      const lza = sz > 0 ? BUILD_LINE : -LOT_GROUND_DEPTH;
      const lzb = sz > 0 ? LOT_GROUND_DEPTH : -BUILD_LINE;
      slab(g, lotM, lxa, lxb, lza, lzb, LOT_Y);
    }
  }
  // dead end of the cross street: sidewalk strip and lot ground for the closing building
  for (const sz of [-1, 1]) {
    const e0 = sz > 0 ? CROSS_LEN : CROSS_END;
    const e1 = sz > 0 ? CROSS_END : CROSS_LEN;
    slab(g, sidewalkM, -CROSS_LINE, CROSS_LINE, sz > 0 ? e0 : -e0, sz > 0 ? e1 : -e1, KERB_H);
    slab(g, lotM, -CROSS_LINE, CROSS_LINE, sz > 0 ? CROSS_END : -LOT_GROUND_DEPTH, sz > 0 ? LOT_GROUND_DEPTH : -CROSS_END, LOT_Y);
  }

  // ---- Median (stops 12 m before the cross-street kerb) ----
  const medianEnd = CROSS_HALF + 12;
  slab(g, sidewalkM, medianEnd, AVENUE_HALF_LEN, -MEDIAN_HALF, MEDIAN_HALF, KERB_H);
  slab(g, sidewalkM, -AVENUE_HALF_LEN, -medianEnd, -MEDIAN_HALF, MEDIAN_HALF, KERB_H);

  // ---- Markings ----
  const white: Box[] = [];
  const yellow: Box[] = [];
  const nearJunction = (x: number, r: number) => Math.abs(x) < r;
  const JUNCTION = MARKINGS.junctionClear;

  // lane dividers (dashed), parking edge (solid), median edge (yellow)
  const laneZ = MEDIAN_HALF + LANE_W; // 5.5
  const parkZ = MEDIAN_HALF + 2 * LANE_W; // 9
  for (let x = -AVENUE_HALF_LEN + 3; x < AVENUE_HALF_LEN; x += MARKINGS.dashSpacing) {
    if (nearJunction(x, JUNCTION)) continue;
    for (const s of [-1, 1]) white.push({ x, y: 0.02, z: s * laneZ, sx: MARKINGS.dashLength, sy: 0.02, sz: MARKINGS.lineWidth });
  }
  for (const s of [-1, 1]) {
    for (const side of [-1, 1]) {
      const x0 = side > 0 ? JUNCTION : -AVENUE_HALF_LEN;
      const x1 = side > 0 ? AVENUE_HALF_LEN : -JUNCTION;
      white.push({ x: (x0 + x1) / 2, y: 0.02, z: s * parkZ, sx: x1 - x0, sy: 0.02, sz: MARKINGS.lineWidth });
      yellow.push({ x: (x0 + x1) / 2, y: 0.02, z: s * (MEDIAN_HALF + 0.25), sx: x1 - x0, sy: 0.02, sz: 0.12 });
    }
  }
  // cross-street centre line (double dashes, yellow)
  for (let z = 24; z < CROSS_LEN - 3; z += 6) {
    for (const s of [-1, 1]) yellow.push({ x: 0, y: 0.02, z: s * z, sx: 0.15, sy: 0.02, sz: 3 });
  }
  // zebra crosswalks: across the avenue at |x| = 10.5, across the cross street at |z| = 15
  for (const s of [-1, 1]) {
    for (let z = -AV_HALF + 0.75; z <= AV_HALF - 0.7; z += 1.1) {
      white.push({ x: s * 10.5, y: 0.03, z, sx: 3, sy: 0.02, sz: 0.55 });
    }
    for (let x = -CROSS_HALF + 0.7; x <= CROSS_HALF - 0.6; x += 1.1) {
      white.push({ x, y: 0.03, z: s * 15, sx: 0.55, sy: 0.02, sz: 3 });
    }
  }
  // stop lines (right-hand traffic: eastbound uses z > 0)
  white.push({ x: -14.5, y: 0.03, z: (MEDIAN_HALF + parkZ) / 2 + 0.2, sx: 0.5, sy: 0.02, sz: parkZ - MEDIAN_HALF });
  white.push({ x: 14.5, y: 0.03, z: -((MEDIAN_HALF + parkZ) / 2 + 0.2), sx: 0.5, sy: 0.02, sz: parkZ - MEDIAN_HALF });
  white.push({ x: -CROSS_HALF / 2, y: 0.03, z: -19.2, sx: CROSS_HALF - 0.4, sy: 0.02, sz: 0.5 }); // southbound lane
  white.push({ x: CROSS_HALF / 2, y: 0.03, z: 19.2, sx: CROSS_HALF - 0.4, sy: 0.02, sz: 0.5 }); //  northbound lane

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
  for (const s of [-1, 1]) {
    const off = s > 0 ? LAMP.stagger : 0;
    for (let x = -LAMP.range; x <= LAMP.range; x += LAMP.spacing) {
      const lx = x + off;
      if (nearJunction(lx, LAMP.junctionClear) || Math.abs(lx) > LAMP.maxX) continue;
      const pz = s * (AV_HALF + 0.9);
      poles.push({ x: lx, y: POLE_H / 2, z: pz, sx: 0.28, sy: POLE_H, sz: 0.28 });
      arms.push({ x: lx, y: POLE_H, z: pz - s * 1.3, sx: 0.12, sy: 0.12, sz: 2.6 });
      heads.push({ x: lx, y: POLE_H - 0.08, z: pz - s * 2.4, sx: 0.5, sy: 0.14, sz: 1.0 });
      pools.push({ x: lx, y: 0.045, z: pz - s * 3, sx: 1, sy: 1, sz: 1 });
      lampPositions.push({ x: lx, z: pz });
      lampHeads.push({ x: lx, y: POLE_H - 0.3, z: pz - s * 2.4 });
    }
  }
  // cross street: both kerbs, staggered, arm reaching over the roadway
  for (const sz of [-1, 1]) {
    for (const s of [-1, 1]) {
      for (let z = LAMP.crossStart + (s > 0 ? LAMP.stagger : 0); z <= CROSS_LEN - LAMP.crossEndMargin; z += LAMP.spacing) {
        const lz = sz * z;
        const px = s * (CROSS_HALF + 0.9);
        poles.push({ x: px, y: POLE_H / 2, z: lz, sx: 0.28, sy: POLE_H, sz: 0.28 });
        arms.push({ x: px - s * 1.3, y: POLE_H, z: lz, sx: 2.6, sy: 0.12, sz: 0.12 });
        heads.push({ x: px - s * 2.4, y: POLE_H - 0.08, z: lz, sx: 1.0, sy: 0.14, sz: 0.5 });
        pools.push({ x: px - s * 3, y: 0.045, z: lz, sx: 1, sy: 1, sz: 1 });
        lampPositions.push({ x: px, z: lz });
        lampHeads.push({ x: px - s * 2.4, y: POLE_H - 0.3, z: lz });
      }
    }
  }
  g.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(C.pole, 0.5, 0.6), poles));
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), arms));
  g.add(glowBoxes(heads.map((h) => ({ ...h, color: C.lampHead, gain: 3.5 })), box));
  // Soft glow on the ground under each head and a faint light shaft in the air. Real light comes from
  // the pooled SpotLights near the viewer (neon.ts); these two only sell the far lamps.
  const poolMat = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    color: LAMP.groundGlow.color,
    transparent: true,
    opacity: LAMP.groundGlow.opacity,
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
  });
  const shafts = instanced(
    new THREE.ConeGeometry(LAMP.shaft.radius, SHAFT_H, 20, 1, true),
    shaftMat,
    lampHeads.map((h) => ({ x: h.x, y: h.y - SHAFT_H / 2, z: h.z, sx: 1, sy: 1, sz: 1 })),
  );
  shafts.receiveShadow = false;
  shafts.raycast = () => {};
  g.add(shafts);

  // ---- Traffic signals: one pole per corner, a head facing each approach ----
  const sigPoles: Box[] = [];
  const sigBodies: Box[] = [];
  const sigGreen: Box[] = [];
  const sigRed: Box[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * (CROSS_HALF + 1);
      const pz = sz * (AV_HALF + 1);
      sigPoles.push({ x: px, y: 2.75, z: pz, sx: 0.22, sy: 5.5, sz: 0.22 });
      // head facing the avenue approach (towards +sx)
      sigBodies.push({ x: px + sx * 0.3, y: 5.0, z: pz, sx: 0.4, sy: 1.1, sz: 0.5 });
      sigGreen.push({ x: px + sx * 0.52, y: 4.7, z: pz, sx: 0.05, sy: 0.3, sz: 0.3 });
      // head facing the cross-street approach (towards +sz)
      sigBodies.push({ x: px, y: 5.0, z: pz + sz * 0.3, sx: 0.5, sy: 1.1, sz: 0.4 });
      sigRed.push({ x: px, y: 5.3, z: pz + sz * 0.52, sx: 0.3, sy: 0.3, sz: 0.05 });
    }
  }
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), sigPoles));
  g.add(instanced(box, mat(0x14161b, 0.6), sigBodies));
  g.add(glowBoxes(sigGreen.map((b) => ({ ...b, color: C.green, gain: 4 })), box));
  g.add(glowBoxes(sigRed.map((b) => ({ ...b, color: C.red, gain: 4 })), box));

  // ---- Fences: dark panels with a neon cap, closing the gaps between buildings ----
  const fencePanels: Box[] = [];
  const fenceCaps: Glow[] = [];
  FENCES.forEach((f, i) => {
    fencePanels.push({ x: f.x, y: FENCE_H / 2, z: f.z, sx: f.sx, sy: FENCE_H, sz: f.sz });
    fenceCaps.push({ x: f.x, y: FENCE_H + 0.1, z: f.z, sx: f.sx + 0.1, sy: 0.2, sz: f.sz + 0.1, color: NEON[(i + 1) % 3 === 0 ? 0 : (i % 2) + 1], gain: 3 });
  });
  const fencePanelMesh = instanced(box, mat(C.fence, 0.7, 0.4), fencePanels);
  fencePanelMesh.castShadow = true;
  g.add(fencePanelMesh);
  g.add(glowBoxes(fenceCaps, box));

  g.userData.lampPositions = lampPositions;
  g.userData.lampHeads = lampHeads;
  return g;
}
