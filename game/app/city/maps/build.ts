import * as THREE from "three";

// Small builders for the streets of every map.

export type Box = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry?: number };

export function mat(color: number, rough = 0.85, metal = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

export function instanced(geo: THREE.BufferGeometry, material: THREE.Material, items: Box[]): THREE.InstancedMesh {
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

// A flat rectangle at height y.
export function flat(group: THREE.Group, material: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  mesh.receiveShadow = true;
  group.add(mesh);
}
