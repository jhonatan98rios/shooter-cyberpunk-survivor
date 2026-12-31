import * as THREE from "three";
import type { Quality } from "../config/quality";
import { RENDER } from "../config/render";
import type { HitWorld } from "../core/hits";
import type { CityMap } from "../maps/types";

// Night lighting (numbers in config/render.ts). Cool key light, dim sky fill, four coloured accents
// at the two crossings, then everything else is neon, lamps and an environment map of coloured panels
// (see world/neon.ts). Also the big dark ground plane under everything, which bullets can hit.

// Where the key light of a map stands and what its shadows cover. zCentre: light and target are both moved by it
export type KeyLight = {
  color?: number; // without: as RENDER.sun says
  intensity?: number;
  fill?: { sky: number; ground: number }; // the light from everywhere, from above and from below
  zCentre: number;
  position: [number, number, number];
  shadowBox: { left: number; right: number; top: number; bottom: number; near: number; far: number };
};
export type Accent = { color: number; intensity: number; range: number; position: [number, number, number] };

export function addLighting(scene: THREE.Scene, { keyLight, accents }: Pick<CityMap, "keyLight" | "accents">, hits: HitWorld, quality: Quality): { dispose: () => void } {
  const R = RENDER;
  const lights: THREE.Light[] = [];
  lights.push(new THREE.HemisphereLight(keyLight.fill?.sky ?? (quality.simpleMaterials ? R.hemisphere.simpleSky : R.hemisphere.sky), keyLight.fill?.ground ?? R.hemisphere.ground, R.hemisphere.intensity * quality.ambient));
  const sun = new THREE.DirectionalLight(keyLight.color ?? R.sun.color, keyLight.intensity ?? R.sun.intensity);
  const zc = keyLight.zCentre;
  sun.position.set(keyLight.position[0], keyLight.position[1], keyLight.position[2] + zc);
  sun.target.position.set(0, 0, zc);
  scene.add(sun.target);
  sun.castShadow = quality.shadows !== "off";
  if (sun.castShadow) sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
  Object.assign(sun.shadow.camera, keyLight.shadowBox);
  sun.shadow.bias = R.sun.bias;
  sun.shadow.normalBias = R.sun.normalBias;
  lights.push(sun);
  // 2 accents: one at each crossing
  for (const a of accents.filter((_, i) => quality.accents > 0 && i % (4 / quality.accents) === 0)) {
    const l = new THREE.PointLight(a.color, a.intensity, a.range);
    l.position.fromArray(a.position);
    lights.push(l);
  }
  scene.add(...lights);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(R.ground.size, R.ground.size),
    new THREE.MeshStandardMaterial({ color: R.ground.color, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = R.ground.y;
  ground.receiveShadow = true;
  scene.add(ground);
  hits.addSolid(ground);

  return {
    dispose() {
      ground.removeFromParent();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
    },
  };
}
