import * as THREE from "three";
import { LAMP, STREET_COLORS as C } from "../config/world";
import { mulberry32 } from "../core/math";
import { radialTexture, shaftTexture } from "../core/textures";
import { instanced, mat, type Box } from "../maps/build";
import { glowBoxes, type LampHead } from "./neon";

// The street lamps of every map: posts with an arm, glowing heads, the light painted on the ground under them and a
// faint cone in the air. Each map says where they stand. Real light comes from the pooled SpotLights near the viewer
// (world/neon.ts); the last two only sell the far lamps.

export type LampParts = {
  poles: Box[];
  arms: Box[];
  heads: Box[];
  pools: Box[]; // light on the ground
  lampHeads: LampHead[]; // the same order as heads and pools
};

export const noLamps = (): LampParts => ({ poles: [], arms: [], heads: [], pools: [], lampHeads: [] });

// One at (x, z) on the edge of a road along x. toRoad: which way along z its arm reaches.
export function lampAlongX({ poles, arms, heads, pools, lampHeads }: LampParts, x: number, z: number, toRoad: 1 | -1) {
  const H = LAMP.poleHeight;
  poles.push({ x, y: H / 2, z, sx: 0.28, sy: H, sz: 0.28 });
  arms.push({ x, y: H, z: z + toRoad * 1.3, sx: 0.12, sy: 0.12, sz: 2.6 });
  heads.push({ x, y: H - 0.08, z: z + toRoad * 2.4, sx: 0.5, sy: 0.14, sz: 1.0 });
  pools.push({ x, y: 0.045, z: z + toRoad * 3, sx: 1, sy: 1, sz: 1 });
  lampHeads.push({ x, y: H - 0.3, z: z + toRoad * 2.4 });
}

// The same on the edge of a road along z. toRoad: which way along x.
export function lampAlongZ({ poles, arms, heads, pools, lampHeads }: LampParts, x: number, z: number, toRoad: 1 | -1) {
  const H = LAMP.poleHeight;
  poles.push({ x, y: H / 2, z, sx: 0.28, sy: H, sz: 0.28 });
  arms.push({ x: x + toRoad * 1.3, y: H, z, sx: 2.6, sy: 0.12, sz: 0.12 });
  heads.push({ x: x + toRoad * 2.4, y: H - 0.08, z, sx: 1.0, sy: 0.14, sz: 0.5 });
  pools.push({ x: x + toRoad * 3, y: 0.045, z, sx: 1, sy: 1, sz: 1 });
  lampHeads.push({ x: x + toRoad * 2.4, y: H - 0.3, z });
}

export type LampMeshes = { heads: THREE.InstancedMesh; pools: THREE.InstancedMesh; shafts: THREE.InstancedMesh | null };

// shafts: the light cones (see-through, so they cost pixels). lampGlow: strength of the light on the ground.
export function addLamps(g: THREE.Group, box: THREE.BufferGeometry, { poles, arms, heads, pools, lampHeads }: LampParts, look: { shafts: boolean; lampGlow: number }): LampMeshes {
  g.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(C.pole, 0.5, 0.6), poles));
  g.add(instanced(box, mat(C.pole, 0.5, 0.6), arms));
  const headMesh = glowBoxes(heads.map((h) => ({ ...h, color: C.lampHead, gain: 3.5 })), box);
  g.add(headMesh);
  const poolMat = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    color: LAMP.groundGlow.color,
    transparent: true,
    opacity: Math.min(1, LAMP.groundGlow.opacity * look.lampGlow),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolMesh = instanced(new THREE.PlaneGeometry(LAMP.groundGlow.size, LAMP.groundGlow.size).rotateX(-Math.PI / 2), poolMat, pools);
  poolMesh.receiveShadow = false;
  poolMesh.raycast = () => {}; // light effects are not solid: bullets pass through
  g.add(poolMesh);
  if (!look.shafts) return { heads: headMesh, pools: poolMesh, shafts: null };
  const SHAFT_H = LAMP.poleHeight - 0.4;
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
  g.add(shafts);
  return { heads: headMesh, pools: poolMesh, shafts };
}

// ---- A lamp about to give up ----
const FAULT = { cycle: 9, bad: 2.2, rate: 14, dim: 0.12 }; // s from one fit to the next, s one lasts, 1/s it may change at, light left while it is off

// How much light it gives at time t (s): 1 most of the time.
export function faultyLevel(t: number, seed: number): number {
  const at = t + seed * 3.7;
  const cycle = Math.floor(at / FAULT.cycle);
  const start = mulberry32(seed * 7919 + cycle)() * (FAULT.cycle - FAULT.bad);
  const into = at - cycle * FAULT.cycle - start;
  if (into < 0 || into > FAULT.bad) return 1;
  return mulberry32(seed * 104729 + Math.floor(at * FAULT.rate))() < 0.5 ? 1 : FAULT.dim;
}

// Makes the lamps with these places in the list faulty. Call the result with the time (s) every frame: true when one changed.
export function faultyLamps(meshes: LampMeshes, lampHeads: readonly LampHead[], broken: readonly number[]): (t: number) => boolean {
  const all = [meshes.heads, meshes.pools, ...(meshes.shafts ? [meshes.shafts] : [])];
  const lit = new THREE.Color();
  meshes.heads.getColorAt(0, lit);
  const c = new THREE.Color();
  const paint = (i: number, level: number) => {
    for (const mesh of all) mesh.setColorAt(i, (mesh === meshes.heads ? c.copy(lit) : c.set(0xffffff)).multiplyScalar(level));
  };
  lampHeads.forEach((_, i) => paint(i, 1));
  return (t) => {
    let changed = false;
    broken.forEach((i, k) => {
      const level = faultyLevel(t, k + 1);
      if (level === (lampHeads[i].level ?? 1)) return;
      lampHeads[i].level = level;
      paint(i, level);
      changed = true;
    });
    if (changed) for (const mesh of all) mesh.instanceColor!.needsUpdate = true;
    return changed;
  };
}
