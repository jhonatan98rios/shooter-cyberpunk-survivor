import { expect, test } from "bun:test";
import * as THREE from "three";
import { hitNormal } from "./three-utils";
import { mulberry32 } from "./math";
import { quickRays } from "./ray-tree";

const rng = mulberry32(5);
const r = (a: number, b: number) => a + (b - a) * rng();

// Loose triangles of all sizes, and a sphere for the long smooth faces.
const soup = () => {
  const p: number[] = [];
  for (let t = 0; t < 900; t++) {
    const c = [r(-5, 5), r(0, 8), r(-5, 5)];
    const s = r(0.05, 1.5);
    for (let k = 0; k < 9; k++) p.push(c[k % 3] + r(-s, s));
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
};
const street = (g: THREE.BufferGeometry, side: THREE.Side) => {
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side }), 12);
  const place = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    place.position.set(r(-40, 40), r(-1, 1), r(-40, 40));
    place.rotation.set(0, r(0, 7), 0);
    place.scale.set(i === 3 ? -1 : 1, i % 2 ? 1.4 : 1, 1); // one of them mirrored
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
  }
  mesh.position.set(3, 0, -2);
  mesh.updateMatrixWorld(true);
  mesh.computeBoundingSphere();
  return mesh;
};

test.each([["both sides", THREE.DoubleSide], ["front", THREE.FrontSide], ["back", THREE.BackSide]] as const)("a quick ray hits what the slow one hits: %s", (_, side) => {
  for (const g of [soup(), new THREE.SphereGeometry(4, 24, 16)]) {
    const slow = street(g, side);
    const quick = slow.clone();
    quick.updateMatrixWorld(true);
    quick.computeBoundingSphere();
    quickRays(quick);
    expect(quick.raycast).not.toBe(slow.raycast);
    let hits = 0;
    for (let i = 0; i < 1500; i++) {
      const ray = new THREE.Raycaster(new THREE.Vector3(r(-40, 40), r(0, 6), r(-40, 40)), i % 9 ? new THREE.Vector3(r(-1, 1), r(-0.3, 0.3), r(-1, 1)).normalize() : new THREE.Vector3(i % 2, 0, (i + 1) % 2), r(0, 1), r(5, 80));
      const a = ray.intersectObject(slow)[0];
      const b = ray.intersectObject(quick)[0];
      expect(!!b).toBe(!!a);
      if (!a) continue;
      hits++;
      expect(b.distance).toBeCloseTo(a.distance, 2);
      expect(b.point.distanceTo(a.point)).toBeLessThan(0.01);
      expect(b.instanceId).toBe(a.instanceId);
      expect(hitNormal(b, new THREE.Vector3()).dot(hitNormal(a, new THREE.Vector3()))).toBeGreaterThan(0.999);
    }
    expect(hits).toBeGreaterThan(200);
  }
});

test("small meshes keep the ray of Three.js", () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry());
  quickRays(box);
  expect(box.raycast).toBe(THREE.Mesh.prototype.raycast);
});

test("what rays go through on purpose stays that way", () => {
  const cone = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16));
  const nothing = () => {};
  cone.raycast = nothing;
  quickRays(cone);
  expect(cone.raycast).toBe(nothing);
});
