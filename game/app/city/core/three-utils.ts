import * as THREE from "three";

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
