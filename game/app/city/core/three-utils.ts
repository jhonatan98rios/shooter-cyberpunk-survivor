import * as THREE from "three";

// Something that is not in the scene yet but will be once the game runs (a tracer, a bullet hole, an
// enemy). The renderer adds it for one warm-up pass so its shader programs are built while the game
// is loading and not on the first shot or the first spawn. `release` frees what the item created.
export type WarmItem = { object: THREE.Object3D; release?: () => void };

// Frees the GPU memory of every mesh under `root`: geometry, materials and the textures they hold.
// Call it when the object is not used any more. Shared resources are disposed once per call site,
// so do not call it on an object whose resources another live object still uses.
export function disposeObject(root: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; // InstancedMesh and SkinnedMesh are meshes too
    o.geometry.dispose();
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
  });
  mats.forEach((m) => {
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
    m.dispose();
  });
}
