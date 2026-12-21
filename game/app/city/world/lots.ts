import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ASSETS, LOT_Y, LOTS, type Side } from "../plan";
import type { Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { disposeObject } from "../core/three-utils";
import { RENDER } from "../config/render";

// Loads the building GLBs and puts one on every lot of the plan.

export type PlacedInfo = {
  id: string;
  asset: string;
  side: Side;
  box: { min: [number, number, number]; max: [number, number, number] };
};

// Each GLB ships with ground slabs (aprons, 90-200 m wide). They are not part of the building: strip them.
function stripGroundSlab(root: THREE.Object3D) {
  const kill: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && /^(Ground_Plane|Asphalt)/.test(o.name)) kill.push(o);
  });
  kill.forEach((o) => o.removeFromParent());
}

// Stone and concrete materials in the GLBs are authored shinier than a dry city should be (the
// environment map would show on them). Force them matte; leave glass, metal and emissive alone.
function matteStone(root: THREE.Object3D) {
  const { namePattern, minRoughness, maxMetalness } = RENDER.matte;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial) || m.transparent || !namePattern.test(m.name)) continue;
      if (m.emissiveMap || m.emissive.getHex() !== 0) continue;
      m.roughness = Math.max(m.roughness, minRoughness);
      m.metalness = Math.min(m.metalness, maxMetalness);
    }
  });
}

// Cuts triangles that lie entirely below `y` (local space). For models whose ground slab is merged
// into a real mesh. Geometry is replaced, never edited in place.
function trimBelow(root: THREE.Object3D, y: number) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute("position");
    const src = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    const keep: number[] = [];
    for (let t = 0; t < src.length; t += 3) {
      if (pos.getY(src[t]) >= y || pos.getY(src[t + 1]) >= y || pos.getY(src[t + 2]) >= y) keep.push(src[t], src[t + 1], src[t + 2]);
    }
    if (keep.length === src.length) return;
    const ng = g.clone();
    ng.setIndex(keep);
    // computeBoundingBox() ignores the index and would still count the orphaned slab vertices.
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const i of new Set(keep)) box.expandByPoint(v.fromBufferAttribute(pos, i));
    ng.boundingBox = box;
    ng.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    o.geometry = ng;
  });
}

// Puts a building on its street: front (+Z in the model) toward the street, front edge on `line`,
// centred on `centre` along the street, standing on the lot ground.
//   N/S: street runs along x, front edge on z = line.   E/W: street runs along z, front edge on x = line.
const FACE_ROT: Record<Side, number> = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };

function placeLot(source: THREE.Group, centre: number, line: number, side: Side): { holder: THREE.Group; box: THREE.Box3 } {
  const holder = new THREE.Group();
  const inner = source.clone(true);
  stripGroundSlab(inner);
  inner.rotation.y = FACE_ROT[side];
  holder.add(inner);
  holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(holder);
  const y = LOT_Y - b.min.y;
  if (side === "N" || side === "S") {
    const cx = (b.min.x + b.max.x) / 2;
    const pz = side === "N" ? line - b.max.z : line - b.min.z;
    holder.position.set(centre - cx, y, pz);
  } else {
    const cz = (b.min.z + b.max.z) / 2;
    const px = side === "E" ? line - b.min.x : line - b.max.x;
    holder.position.set(px, y, centre - cz);
  }
  holder.updateMatrixWorld(true);
  holder.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { holder, box: new THREE.Box3().setFromObject(holder) };
}

export type Lots = {
  // Resolves with the placed lots, or null if `cancelled()` became true while loading.
  load: (loader: GLTFLoader, cancelled: () => boolean) => Promise<PlacedInfo[] | null>;
  dispose: () => void;
};

// Every placed building is added to `hits` (bullets stop on it) and its footprint to `rects`
// (people cannot walk through it).
export function createLots(scene: THREE.Scene, hits: HitWorld, rects: Rect[]): Lots {
  const loaded: THREE.Group[] = [];
  const holders: THREE.Group[] = [];
  return {
    async load(loader, cancelled) {
      const sources = new Map<string, THREE.Group>();
      // all the GLBs at once: the downloads and the Draco decoding overlap
      await Promise.all(
        [...new Set(LOTS.map((l) => l.asset))].map(async (key) => {
          const gltf = await loader.loadAsync(`/3D/${ASSETS[key].file}.glb`);
          if (cancelled()) return;
          const cut = ASSETS[key].trimBelow;
          if (cut !== undefined) trimBelow(gltf.scene, cut);
          matteStone(gltf.scene);
          sources.set(key, gltf.scene);
          loaded.push(gltf.scene);
        }),
      );
      if (cancelled()) return null;
      const placed: PlacedInfo[] = [];
      for (const lot of LOTS) {
        const src = sources.get(lot.asset);
        if (!src) throw new Error(`asset not loaded: ${lot.asset}`);
        const { holder, box } = placeLot(src, lot.c, lot.line, lot.side);
        scene.add(holder);
        holders.push(holder);
        hits.addSolid(holder);
        rects.push({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z });
        placed.push({
          id: lot.id,
          asset: lot.asset,
          side: lot.side,
          box: { min: box.min.toArray(), max: box.max.toArray() },
        });
      }
      return placed;
    },
    dispose() {
      holders.forEach((h) => scene.remove(h));
      loaded.forEach(disposeObject);
    },
  };
}
