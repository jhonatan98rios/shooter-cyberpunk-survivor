import * as THREE from "three";

// The lights of a motorcycle: a bright lamp in front with a cone of dust in its light, and a red one behind.

const LIGHT = { front: { y: 0.98, z: 0.67, size: 0.13, color: 0xfff0c8, gain: 4 }, back: { y: 0.87, z: -0.96, size: 0.07, color: 0xff1a10, gain: 2.5 } };
const BEAM = { length: 11, radius: 2.4, opacity: 0.07, color: 0xffe2b0 };

// One for all of them: clone it.
export function createHeadlight(): THREE.Group {
  const lights = new THREE.Group();
  for (const { y, z, size, color, gain } of [LIGHT.front, LIGHT.back]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), toneMapped: false, fog: false }));
    lamp.position.set(0, y, z);
    lights.add(lamp);
  }
  const beamGeo = new THREE.ConeGeometry(1, 1, 16, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2); // from its tip along +Z
  const reach = beamGeo.getAttribute("position");
  beamGeo.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: reach.count }, (_, i) => Array(3).fill(1 - reach.getZ(i))).flat(), 3));
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: BEAM.color, vertexColors: true, transparent: true, opacity: BEAM.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.set(0, LIGHT.front.y, LIGHT.front.z);
  beam.rotation.x = 0.06;
  beam.scale.set(BEAM.radius, BEAM.radius, BEAM.length);
  lights.add(beam);
  return lights;
}

// Times the size of the lamp in front and the width of its beam.
export function flare(lights: THREE.Object3D, lamp: number, beam: number) {
  lights.children[0].scale.setScalar(lamp);
  lights.children[2].scale.set(BEAM.radius * beam, BEAM.radius * beam, BEAM.length * beam);
}
