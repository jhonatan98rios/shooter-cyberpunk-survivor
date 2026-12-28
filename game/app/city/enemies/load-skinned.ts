import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { simplifyMaterials } from "../core/simple-materials";
import type { EnemyType } from "./types";

// Loads an enemy's skinned GLB once (loadModel). A type that uses it gets its own size and colours
// (sourceFor), and every enemy of the type is a SkeletonUtils clone of the model.

const CULL_MARGIN = 1.6; // an animated pose reaches farther than the bind pose the bounds are measured in
const NEON = "neon"; // a material with this in its name keeps its own colour and glow (visors, lights on the guns)
const SIMPLE_GLOW = 0.8; // share of the texture's colour shown without any light (simple materials)

export type SkinnedModel = {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  height: number; // GLB units
  minY: number;
  simple: boolean;
};

export type SkinnedSource = {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  materials: Map<THREE.Material, THREE.Material>; // the model's material -> this type's copy of it
  dead: Map<THREE.Material, THREE.Material>; // that copy -> the one he has once dead, which no highlight touches
  scale: number; // GLB units to metres, from the type's height
  lift: number; // m: raises the model so its feet stand on y = 0
};

// `type` gives the file and how its materials are set up.
export async function loadModel(loader: GLTFLoader, type: EnemyType, simpleMaterials = false): Promise<SkinnedModel> {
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
    if (mat.metalnessMap) return; // it says for itself what is metal and what is rubber (the gas masks)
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
      if (m.name.includes(NEON)) return;
      if (m.map) m.emissive.copy(m.color); // the texture's colours as the material shows them (a darkened mask stays dark)
      else m.emissive.set(0xffffff);
      m.emissiveMap = m.map;
      m.emissiveIntensity = m.map ? SIMPLE_GLOW : SIMPLE_GLOW * 0.1;
    });
  }

  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  // Bounds for the "is he on screen" test. Clones get a copy (SkinnedMesh.copy), so nobody measures them again.
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    o.computeBoundingSphere();
    o.boundingSphere!.radius *= CULL_MARGIN;
  });
  return { scene: gltf.scene, clips: new Map(gltf.animations.map((c) => [c.name, c])), height: box.max.y - box.min.y, minY: box.min.y, simple: simpleMaterials };
}

// The model at the type's size and in its colours. Geometry and textures stay shared, and a copied material
// compiles to the same shader program.
export function sourceFor(model: SkinnedModel, type: EnemyType): SkinnedSource {
  const tint = new THREE.Color(...type.look.tint);
  // a tint over 1 makes up for the dark street of the lit materials; the simple ones glow by themselves: hue only
  if (model.simple) tint.multiplyScalar(1 / Math.max(1, tint.r, tint.g, tint.b));
  const materials = new Map<THREE.Material, THREE.Material>();
  model.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || materials.has(o.material) || o.material.name.includes(NEON)) return;
    const m = o.material.clone() as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    m.color.multiply(tint);
    if (model.simple) m.emissive.multiply(tint);
    else m.emissive.set(...type.look.glow);
    materials.set(o.material, m);
  });
  const scale = type.height / model.height;
  const dead = new Map([...materials.values()].map((m) => [m, m.clone()]));
  return { scene: model.scene, clips: model.clips, materials, dead, scale, lift: -model.minY * scale };
}
