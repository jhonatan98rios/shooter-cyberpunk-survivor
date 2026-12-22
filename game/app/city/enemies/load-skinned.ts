import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { simplifyMaterials } from "../core/simple-materials";
import type { EnemyType } from "./types";

// Loads an enemy's skinned GLB once. Every enemy of the type is a SkeletonUtils clone of it.

const SIMPLE_GLOW = 0.8; // share of the texture's colour shown without any light (simple materials)

export type SkinnedSource = {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  scale: number; // GLB units to metres, from the type's height
  lift: number; // m: raises the model so its feet stand on y = 0
};

export async function loadSkinned(loader: GLTFLoader, type: EnemyType, simpleMaterials = false): Promise<SkinnedSource> {
  const gltf = await loader.loadAsync(type.model);

  // Some GLBs (Sketchfab downloads) use KHR_materials_pbrSpecularGlossiness, which this three.js no
  // longer reads: their textures are not applied. Read the diffuse texture from the JSON and set it
  // as the base map.
  type Def = { name?: string; extensions?: { KHR_materials_pbrSpecularGlossiness?: { diffuseTexture?: { index: number } } } };
  const defs: Def[] = gltf.parser.json.materials ?? [];
  const jobs: Promise<void>[] = [];
  const M = type.material;
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshStandardMaterial;
    const idx = defs.find((d) => d.name === mat.name)?.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture?.index;
    const gun = mat.name.includes(M.gunName);
    mat.metalness = gun ? M.gunMetalness : M.bodyMetalness; // the loader's default of 1 would render everything black
    mat.roughness = gun ? M.gunRoughness : M.bodyRoughness;
    if (idx === undefined) return;
    jobs.push(
      gltf.parser.getDependency("texture", idx).then((t: THREE.Texture) => {
        t.colorSpace = THREE.SRGBColorSpace;
        mat.map = t;
        mat.needsUpdate = true;
      }),
    );
  });
  await Promise.all(jobs);
  if (simpleMaterials) {
    simplifyMaterials(gltf.scene);
    // no street lights reach him in this mode: he glows a little in his own colours, or he is a black shape
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshLambertMaterial;
      m.emissive.set(0xffffff);
      m.emissiveMap = m.map;
      m.emissiveIntensity = m.map ? SIMPLE_GLOW : SIMPLE_GLOW * 0.1;
    });
  }

  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  const scale = type.height / (box.max.y - box.min.y);
  return { scene: gltf.scene, clips: new Map(gltf.animations.map((c) => [c.name, c])), scale, lift: -box.min.y * scale };
}
