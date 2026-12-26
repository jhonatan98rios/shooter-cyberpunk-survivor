import * as THREE from "three";

// Makes whatever is drawn with some materials shine in one colour, more or less. The materials keep their shader programs.

type Glowing = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
export type Highlight = (k: number) => void; // 0: as they were, 1: full

const MAPPED = 12; // the glow is multiplied by the texture where there is one, and most of those are dark

export function createHighlight(materials: Iterable<THREE.Material>, color: THREE.Color): Highlight {
  const all = [...new Set(materials)]
    .filter((m): m is Glowing => "emissive" in m)
    .map((m) => ({ m, own: m.emissive.clone(), extra: color.clone().multiplyScalar((m.emissiveMap ? MAPPED : 1) / (m.emissiveIntensity || 1)) }));
  let now = 0;
  return (k) => {
    if (k === now) return;
    now = k;
    for (const { m, own, extra } of all) m.emissive.setRGB(own.r + extra.r * k, own.g + extra.g * k, own.b + extra.b * k);
  };
}

export function materialsOf(root: THREE.Object3D): THREE.Material[] {
  const found: THREE.Material[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) found.push(...(Array.isArray(o.material) ? o.material : [o.material]));
  });
  return found;
}
