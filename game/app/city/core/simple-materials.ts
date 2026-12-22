import * as THREE from "three";

// Cheap stand-ins for PBR materials, for the low and medium quality tiers: Lambert shading with the colour and glow
// textures only (no normal, roughness, metalness or occlusion maps, no reflections).

const METAL_DARKEN = 0.4; // metal has little colour of its own under PBR; Lambert would show it too bright

export function toLambert(m: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    name: m.name,
    color: m.color.clone().multiplyScalar(1 - METAL_DARKEN * (m.metalnessMap ? 0.5 : m.metalness)),
    map: m.map,
    emissive: m.emissive,
    emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity,
    vertexColors: m.vertexColors,
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    depthWrite: m.depthWrite,
    side: m.side,
    forceSinglePass: true, // see-through double-sided meshes are drawn once, not back then front
    polygonOffset: m.polygonOffset,
    polygonOffsetFactor: m.polygonOffsetFactor,
    polygonOffsetUnits: m.polygonOffsetUnits,
  });
}

// Replaces every PBR material under `root`. Call it before the first draw: the old materials have nothing on
// the GPU yet, so there is nothing to free.
export function simplifyMaterials(root: THREE.Object3D) {
  const done = new Map<THREE.Material, THREE.Material>();
  const swap = (m: THREE.Material) => {
    if (!(m instanceof THREE.MeshStandardMaterial)) return m;
    const s = done.get(m) ?? toLambert(m);
    done.set(m, s);
    return s;
  };
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}
