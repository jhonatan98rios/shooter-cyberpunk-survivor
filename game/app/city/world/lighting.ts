import * as THREE from "three";
import type { Quality } from "../config/quality";
import { RENDER } from "../config/render";
import type { HitWorld } from "../core/hits";

// Night lighting (numbers in config/render.ts). Cool key light (city glow on the clouds), dim sky fill, four coloured accents
// at the two crossings, then everything else is neon, lamps and an environment map of coloured panels
// (see neon.ts). Also the big dark ground plane under everything, which bullets can hit.

export function addLighting(scene: THREE.Scene, hits: HitWorld, quality: Quality): { dispose: () => void } {
  const R = RENDER;
  const lights: THREE.Light[] = [];
  lights.push(new THREE.HemisphereLight(quality.simpleMaterials ? R.hemisphere.simpleSky : R.hemisphere.sky, R.hemisphere.ground, R.hemisphere.intensity * quality.ambient));
  const sun = new THREE.DirectionalLight(R.sun.color, R.sun.intensity);
  const zc = R.sun.zCentre;
  sun.position.set(R.sun.position[0], R.sun.position[1], R.sun.position[2] + zc);
  sun.target.position.set(0, 0, zc);
  scene.add(sun.target);
  sun.castShadow = quality.shadows !== "off";
  if (sun.castShadow) sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
  Object.assign(sun.shadow.camera, R.sun.shadowBox);
  sun.shadow.bias = R.sun.bias;
  sun.shadow.normalBias = R.sun.normalBias;
  lights.push(sun);
  // 2 accents: one at each crossing
  for (const a of R.accents.filter((_, i) => quality.accents > 0 && i % (4 / quality.accents) === 0)) {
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
