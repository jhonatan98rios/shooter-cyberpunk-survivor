import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { hitNormal } from "./three-utils";

function shoot(object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  object.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize());
  return ray.intersectObject(object, true)[0];
}

describe("hitNormal", () => {
  test("a plain mesh: face normal through the mesh's world matrix", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    mesh.rotation.y = Math.PI / 2; // local +Z faces world +X
    const hit = shoot(mesh, new THREE.Vector3(10, 0, 0), new THREE.Vector3(0, 0, 0));
    const n = hitNormal(hit, new THREE.Vector3());
    expect(n.x).toBeCloseTo(1);
    expect(n.z).toBeCloseTo(0);
  });

  test("an instanced mesh: the instance's rotation counts too", () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial(), 2);
    const m = new THREE.Matrix4();
    mesh.setMatrixAt(0, m.makeTranslation(-50, 0, 0));
    mesh.setMatrixAt(1, m.makeRotationY(Math.PI / 2).setPosition(50, 0, 0)); // local +Z faces world +X
    mesh.computeBoundingSphere();
    const hit = shoot(mesh, new THREE.Vector3(80, 0, 0), new THREE.Vector3(50, 0, 0));
    expect(hit.instanceId).toBe(1);
    const n = hitNormal(hit, new THREE.Vector3());
    expect(n.x).toBeCloseTo(1);
    expect(n.z).toBeCloseTo(0);
    expect(n.length()).toBeCloseTo(1);
  });

  test("no face: straight up", () => {
    const n = hitNormal({ object: new THREE.Object3D(), distance: 1, point: new THREE.Vector3() } as THREE.Intersection, new THREE.Vector3());
    expect(n.toArray()).toEqual([0, 1, 0]);
  });
});
