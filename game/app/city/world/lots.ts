import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ASSETS, type AssetKey } from "../config/assets";
import { LOT_Y } from "../config/world";
import type { Lot, Side } from "../maps/lot";
import type { Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { disposeObject } from "../core/three-utils";
import type { Quality } from "../config/quality";
import { RENDER } from "../config/render";
import { shrinkBaked } from "../core/textures";
import { farOf, optimizeModel, solidsOf } from "./model-optimize";

// Loads the building GLBs and puts one on every lot of the plan.
//
// The 132 lots use 11 models of 3 to 63 parts each, so one mesh per part per lot would be ~2,400 draw
// calls in every pass (shadow, scene, outline, puddle mirror). Instead the parts are merged as far as the
// quality tier allows (model-optimize.ts), and each merged part of each model is ONE InstancedMesh holding
// every lot that uses the model. The number of draw calls does not depend on the lot count.
//
// An instanced mesh can only be culled as a whole, so culling is done here, per lot, against the
// camera (`cull`): the instances in view are moved to the front of the buffer, nearest lot first (an
// instanced draw has no depth sorting of its own, and far-to-near order overdraws the PBR shading many
// times), and a draw call only draws those (onBeforeRender). Anything else (the sun shadow map, bullets)
// sees all instances. The puddle mirror (a second camera) draws only the lots within `mirrorRange`: they
// are the first ones of the near-to-far order, so it is a shorter prefix of the same buffer.

export type PlacedInfo = {
  id: string;
  asset: string;
  side: Side;
  box: { min: [number, number, number]; max: [number, number, number] };
};

// A building as the rest of the game sees it.
export type Placed = { asset: AssetKey; side: Side; box: THREE.Box3; place: THREE.Matrix4 }; // place: from the model to the world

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

// Some models ship neon at an emissive strength of 8, which bloom turns into a white smear. Flat-colour
// emissives are capped to RENDER.emissiveMaxLuminance; textured ones (windows, signs) are authored in range.
function capEmissive(root: THREE.Object3D) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (seen.has(m) || !(m instanceof THREE.MeshStandardMaterial) || m.emissiveMap) continue;
      seen.add(m);
      const lum = 0.2126 * m.emissive.r + 0.7152 * m.emissive.g + 0.0722 * m.emissive.b; // linear colour
      if (lum > 0) m.emissiveIntensity = Math.min(m.emissiveIntensity, RENDER.emissiveMaxLuminance / lum);
    }
  });
}

// Keeps pooled point lights from showing up as pin-point glints on glass and polished metal.
function softenGlints(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m instanceof THREE.MeshStandardMaterial) m.roughness = Math.max(m.roughness, RENDER.minRoughness);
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

// Removes the loose LED rods from the mesh called `name`: thin vertical tubes (under 0.3 m across, 4-40 m
// tall) that hang on a facade at some height and start and end at nothing. A mesh is a soup of separate
// solids, which are told apart first; full-height frame lines (taller than 40 m)
// and horizontal strips are kept, and so are posts that stand on the ground. Geometry is replaced, never edited in place.
function dropLooseRods(root: THREE.Object3D, name: string) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.name !== name) return;
    const g = o.geometry as THREE.BufferGeometry;
    const idx = g.index ? Array.from(g.index.array) : Array.from({ length: g.getAttribute("position").count }, (_, i) => i);
    const { find, box } = solidsOf(g);
    const rod = (r: number) => {
      const b = box.get(r)!;
      const s = b.getSize(new THREE.Vector3());
      return b.min.y > 0.5 && s.x < 0.3 && s.z < 0.3 && s.y > 4 && s.y < 40;
    };
    const keep: number[] = [];
    for (let t = 0; t < idx.length; t += 3) if (!rod(find(idx[t]))) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    if (keep.length === idx.length) return;
    const ng = g.clone();
    ng.setIndex(keep);
    ng.computeBoundingBox();
    ng.computeBoundingSphere();
    o.geometry = ng;
  });
}

// Puts a building on its street: front (+Z in the model) toward the street, front edge on `line`,
// centred on `centre` along the street, standing on the lot ground.
//   N/S: street runs along x, front edge on z = line.   E/W: street runs along z, front edge on x = line.
const FACE_ROT: Record<Side, number> = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };

// The holder is a scratch copy: it only gives the world matrix of every part and the lot's box.
function placeLot(source: THREE.Group, centre: number, line: number, side: Side, ground: number): { holder: THREE.Group; box: THREE.Box3; place: THREE.Matrix4 } {
  const holder = new THREE.Group();
  const inner = source.clone(true);
  inner.rotation.y = FACE_ROT[side];
  holder.add(inner);
  holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(holder);
  const y = ground - b.min.y;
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
  return { holder, box: new THREE.Box3().setFromObject(holder), place: inner.matrixWorld.clone() };
}

// The changes every building model needs before it is drawn.
export function dressModel(root: THREE.Object3D) {
  matteStone(root);
  capEmissive(root);
  softenGlints(root);
}

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(o);
  });
  return out;
}

// One part of one model, drawn for every lot that uses the model.
type Part = {
  mesh: THREE.InstancedMesh;
  asset: string;
  canonical: Float32Array; // matrices in lot order (never reordered)
  inView: number; // instances at the front of the buffer that are in view
  mirror: number; // of those, the ones within the mirror range (they come first)
  far: THREE.InstancedMesh | null; // draws the lots in view past lodDistance without small details; `mesh` then stops there
};

const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -1000, 0).elements;

export type Lots = {
  // Resolves with the placed lots, or null if `cancelled()` became true while loading.
  load: (loader: GLTFLoader, cancelled: () => boolean) => Promise<PlacedInfo[] | null>;
  // Call once per frame before drawing: only the lots in the camera's view are drawn by the scene,
  // outline and mirror passes.
  cull: (camera: THREE.Camera) => void;
  placed: () => readonly Placed[]; // in the order of the map, empty until loaded
  stands: (lot: number) => boolean;
  setGone: (lot: number, gone: boolean) => void; // takes a building off its lot, or puts it back
  showAll: () => void; // for one redraw of a static shadow map: the next cull hides again what is out of view
  stats: () => { lots: number; inView: number; parts: number }; // for tests and the debug hook
  dispose: () => void;
};

// Every placed building is added to `hits` (bullets stop on it) and its footprint to `rects`
// (people cannot walk through it).
export function createLots(scene: THREE.Scene, lots: readonly Lot[], hits: HitWorld, rects: Rect[], quality: Quality, mirrorRange = Infinity): Lots {
  // A part with no lot in view still costs its full set-up on the CPU, so it is hidden. Not with live shadows:
  // the shadow map skips hidden meshes, and it needs the whole city.
  const hideUnseen = quality.shadows !== "live";
  const loaded: THREE.Group[] = [];
  const parts: Part[] = [];
  const boxes: THREE.Box3[] = []; // per lot, in the order of the map
  const all: Placed[] = [];
  const gone = new Map<number, Float32Array[]>(); // lots without their building: the matrices it had, per part of its model
  const lotsOfAsset = new Map<string, number[]>(); // lot indices, in instance order
  const slotOf: number[] = []; // per lot: its position in lotsOfAsset
  const near = new Map<string, number[]>(); // per asset, this frame: lots in view, nearest first
  const far = new Map<string, number[]>(); // per asset, this frame: the other lots
  let inView = 0;
  const frustum = new THREE.Frustum();
  const viewProj = new THREE.Matrix4();
  const lastViewProj = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const eye = new THREE.Vector3();
  let viewCamera: THREE.Camera | null = null; // the player's camera: any other camera drawing the lots is the mirror
  const dist: number[] = [];
  const order: number[] = [];

  // Fills every part's buffer: the lots in `near` first, then the rest.
  function reorder() {
    for (const part of parts) {
      const first = near.get(part.asset)!;
      const rest = far.get(part.asset)!;
      const out = part.mesh.instanceMatrix.array as Float32Array;
      let next = 0;
      for (const li of first) out.set(part.canonical.subarray(slotOf[li] * 16, slotOf[li] * 16 + 16), next++ * 16);
      part.inView = next;
      if (part.far) {
        const lodDistance = quality.lodDistance * (ASSETS[part.asset as AssetKey].detail ?? 1);
        while (part.inView > 0 && dist[first[part.inView - 1]] > lodDistance) part.inView--;
        part.far.count = next - part.inView;
        part.far.visible = part.far.count > 0;
        (part.far.instanceMatrix.array as Float32Array).set(out.subarray(part.inView * 16, next * 16));
        part.far.instanceMatrix.needsUpdate = true;
      }
      part.mirror = 0;
      while (part.mirror < next && dist[first[part.mirror]] <= mirrorRange) part.mirror++;
      for (const li of rest) out.set(part.canonical.subarray(slotOf[li] * 16, slotOf[li] * 16 + 16), next++ * 16);
      part.mesh.instanceMatrix.needsUpdate = true;
      if (hideUnseen) part.mesh.visible = part.inView > 0; // bullets still hit it: a raycast ignores `visible`
    }
  }

  return {
    async load(loader, cancelled) {
      const sources = new Map<string, THREE.Group>();
      // all the GLBs at once: the downloads and the Draco decoding overlap
      await Promise.all(
        [...new Set(lots.map((l) => l.asset))].map(async (key) => {
          const gltf = await loader.loadAsync(`/3D/${ASSETS[key].file}.glb`);
          if (cancelled()) return;
          stripGroundSlab(gltf.scene);
          const cut = ASSETS[key].trimBelow;
          if (cut !== undefined) trimBelow(gltf.scene, cut);
          const rods = ASSETS[key].dropRods;
          if (rods) dropLooseRods(gltf.scene, rods);
          dressModel(gltf.scene);
          shrinkBaked(gltf.scene, quality.textureScale);
          const model = optimizeModel(gltf.scene, { simple: quality.simpleMaterials, far: Number.isFinite(quality.lodDistance) });
          sources.set(key, model);
          loaded.push(model);
        }),
      );
      if (cancelled()) return null;

      // Place every lot on a scratch copy of its model and keep the world matrix of each part.
      const placed: PlacedInfo[] = [];
      const lotCount = new Map<string, number>();
      for (const l of lots) lotCount.set(l.asset, (lotCount.get(l.asset) ?? 0) + 1);
      const matrices = new Map<string, Float32Array[]>(); // asset -> per part, 16 floats per lot
      for (const lot of lots) {
        const src = sources.get(lot.asset);
        if (!src) throw new Error(`asset not loaded: ${lot.asset}`);
        const { holder, box, place } = placeLot(src, lot.c, lot.line, lot.side, lot.y ?? LOT_Y);
        const slots = lotsOfAsset.get(lot.asset) ?? [];
        lotsOfAsset.set(lot.asset, slots);
        const own = meshesOf(holder);
        const perPart = matrices.get(lot.asset) ?? own.map(() => new Float32Array(lotCount.get(lot.asset)! * 16));
        matrices.set(lot.asset, perPart);
        own.forEach((m, i) => m.matrixWorld.toArray(perPart[i], slots.length * 16));
        slotOf[boxes.length] = slots.length;
        slots.push(boxes.length);
        boxes.push(box);
        all.push({ asset: lot.asset, side: lot.side, box, place });
        rects.push({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z });
        placed.push({
          id: lot.id,
          asset: lot.asset,
          side: lot.side,
          box: { min: box.min.toArray(), max: box.max.toArray() },
        });
      }

      // One InstancedMesh per part of each model.
      for (const [asset, perPart] of matrices) {
        const count = lotsOfAsset.get(asset)!.length;
        meshesOf(sources.get(asset)!).forEach((src, i) => {
          const mesh = new THREE.InstancedMesh(src.geometry, src.material, count);
          mesh.name = src.name;
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.instanceMatrix.array.set(perPart[i]);
          mesh.castShadow = quality.shadows !== "off";
          mesh.receiveShadow = true;
          mesh.frustumCulled = false; // the union of all lots is the whole city: `cull` does the work
          mesh.computeBoundingBox(); // bullets: needs every instance, so before any cull
          mesh.computeBoundingSphere();
          const part: Part = { mesh, asset, canonical: perPart[i], inView: count, mirror: count, far: null };
          mesh.onBeforeRender = (_renderer, _scene, camera) => {
            mesh.count = camera === viewCamera ? part.inView : part.mirror;
          };
          mesh.onAfterRender = () => {
            mesh.count = count; // the shadow map and raycasts see every instance
          };
          const farGeo = farOf(src);
          if (farGeo) {
            // only for the eye: bullets and the shadow map use the full mesh
            part.far = new THREE.InstancedMesh(farGeo, src.material, count);
            part.far.name = `${src.name}_far`;
            part.far.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            part.far.instanceMatrix.array.set(perPart[i]); // drawn by the warm-up frame, before the first cull
            part.far.receiveShadow = true;
            part.far.frustumCulled = false;
            scene.add(part.far);
          }
          parts.push(part);
          scene.add(mesh);
          hits.addSolid(mesh);
        });
      }
      inView = boxes.length;
      for (const asset of lotsOfAsset.keys()) {
        near.set(asset, []);
        far.set(asset, []);
      }
      return placed;
    },
    cull(camera) {
      if (!boxes.length) return;
      viewCamera = camera;
      camera.updateMatrixWorld();
      viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (viewProj.equals(lastViewProj)) return; // standing still: the buffers are already right
      lastViewProj.copy(viewProj);
      frustum.setFromProjectionMatrix(viewProj);
      camera.getWorldPosition(eye);
      for (const list of near.values()) list.length = 0;
      for (const list of far.values()) list.length = 0;
      order.length = 0;
      lots.forEach((lot, li) => {
        if (!gone.has(li) && frustum.intersectsBox(boxes[li])) {
          dist[li] = boxes[li].distanceToPoint(eye);
          order.push(li);
        } else far.get(lot.asset)!.push(li);
      });
      order.sort((a, b) => dist[a] - dist[b]);
      for (const li of order) near.get(lots[li].asset)!.push(li);
      inView = order.length;
      reorder();
    },
    placed: () => all,
    stands: (lot) => !gone.has(lot),
    setGone(lot, isGone) {
      if (gone.has(lot) === isGone) return;
      const own = parts.filter((p) => p.asset === lots[lot].asset);
      const at = slotOf[lot] * 16;
      if (isGone) {
        gone.set(lot, own.map((p) => p.canonical.slice(at, at + 16)));
        for (const p of own) p.canonical.set(NOWHERE, at); // bullets and the shadow map see every instance
      } else {
        const had = gone.get(lot)!;
        own.forEach((p, i) => p.canonical.set(had[i], at));
        gone.delete(lot);
      }
      lastViewProj.elements.fill(0); // the next cull fills the buffers again
    },
    showAll() {
      for (const part of parts) part.mesh.visible = true;
      lastViewProj.elements.fill(0);
    },
    stats: () => ({ lots: boxes.length, inView, parts: parts.length }),
    dispose() {
      for (const part of parts) {
        part.mesh.removeFromParent();
        part.mesh.dispose();
        part.far?.removeFromParent();
        part.far?.geometry.dispose();
        part.far?.dispose();
      }
      parts.length = 0;
      loaded.forEach(disposeObject);
    },
  };
}
