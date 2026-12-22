import * as THREE from "three";

const instanceMatrix = new THREE.Matrix4();

// World-space surface normal at a raycast hit. For an instanced mesh the face normal is in the space of
// the instance, so the instance's own matrix has to be applied before the mesh's. Without a face (a
// point or a line) it is straight up.
export function hitNormal(hit: THREE.Intersection, out: THREE.Vector3): THREE.Vector3 {
  if (!hit.face) return out.set(0, 1, 0);
  out.copy(hit.face.normal);
  if (hit.instanceId !== undefined && (hit.object as THREE.InstancedMesh).isInstancedMesh) {
    (hit.object as THREE.InstancedMesh).getMatrixAt(hit.instanceId, instanceMatrix);
    out.transformDirection(instanceMatrix);
  }
  return out.transformDirection(hit.object.matrixWorld);
}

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
