import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { blocksOf, type Block, type FallingBlock } from "./fall";

// Draws the blocks of a fractured building with one draw call per material: all of them are one skinned mesh, and every
// block hangs from a bone of its own. The geometry is shared by all the buildings of the same model.

export type Fractured = { blocks: Block[]; parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[]; inverses: THREE.Matrix4[]; size: THREE.Vector3 };

export function prepareFractured(root: THREE.Object3D): Fractured {
  const ids: string[] = [];
  root.traverse((o) => {
    if (/^Block_[A-Z0-9]+$/i.test(o.name) && !/^Block_/.test(o.parent?.name ?? "")) ids.push(o.name);
  });
  const blocks = blocksOf(root, ids);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  blocks.forEach((b, i) => {
    root.getObjectByName(b.id)!.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      const n = g.getAttribute("position").count;
      const bone = new Uint16Array(n * 4);
      const weight = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        bone[v * 4] = i;
        weight[v * 4] = 1;
      }
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(bone, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
      const list = byMaterial.get(o.material as THREE.Material) ?? [];
      byMaterial.set(o.material as THREE.Material, list);
      list.push(g);
    });
  });
  const parts = [...byMaterial].map(([material, geos]) => {
    const geometry = mergeGeometries(geos);
    if (!geometry) throw new Error("the blocks could not be merged");
    return { geometry, material };
  });
  const box = new THREE.Box3().setFromObject(root);
  return { blocks, parts, inverses: blocks.map((b) => new THREE.Matrix4().makeTranslation(-b.at.x, -b.at.y, -b.at.z)), size: box.getSize(new THREE.Vector3()) };
}

export type Rubble = {
  group: THREE.Group;
  show: (blocks: readonly FallingBlock[]) => void; // puts every block where it is now
  settle: () => THREE.Mesh; // it stays as it is: gives a mesh for bullets to hit, not for drawing
  dispose: () => void;
};

const ONE = new THREE.Vector3(1, 1, 1);

export function createRubble({ blocks, parts, inverses }: Fractured, shadows: boolean): Rubble {
  const bones = blocks.map(() => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false; // not in the scene: show() places them
    return bone;
  });
  const skeleton = new THREE.Skeleton(bones, inverses);
  const group = new THREE.Group();
  const identity = new THREE.Matrix4();
  for (const { geometry, material } of parts) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(skeleton, identity);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // until it lies still
    mesh.raycast = () => {}; // bullets use the mesh of settle()
    group.add(mesh);
  }
  let solid: THREE.Mesh | null = null;
  return {
    group,
    show(state) {
      state.forEach((b, i) => bones[i].matrixWorld.compose(b.position, b.rotation, ONE));
    },
    settle() {
      solid?.geometry.dispose();
      const m = new THREE.Matrix4();
      const matrices = bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, inverses[i]));
      const baked = parts.map(({ geometry }) => {
        const pos = geometry.getAttribute("position");
        const skin = geometry.getAttribute("skinIndex");
        const v = new THREE.Vector3();
        const out = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(m.copy(matrices[skin.getX(i)])).toArray(out, i * 3);
        const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(out, 3));
        g.setIndex(geometry.index);
        return g;
      });
      const geometry = mergeGeometries(baked)!;
      geometry.computeBoundingSphere();
      for (const o of group.children) {
        const mesh = o as THREE.SkinnedMesh;
        mesh.boundingSphere = geometry.boundingSphere!.clone();
        mesh.frustumCulled = true;
      }
      solid = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      return solid;
    },
    dispose() {
      group.removeFromParent();
      skeleton.dispose();
      solid?.geometry.dispose();
    },
  };
}
