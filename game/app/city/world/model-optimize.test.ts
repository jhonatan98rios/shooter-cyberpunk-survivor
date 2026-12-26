import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { farGeometry, farOf, optimizeModel, solidsOf } from "./model-optimize";

const box = (size: number, x: number, m: THREE.Material) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), m);
  mesh.position.x = x;
  return mesh;
};
const triangles = (g: THREE.BufferGeometry) => g.index!.count / 3;
const meshes = (g: THREE.Group) => g.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];

describe("optimizeModel", () => {
  test("parts with the same material become one mesh, in the same place", () => {
    const [a, b] = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()];
    const root = new THREE.Group();
    root.add(box(1, 0, a), box(1, 10, a), box(1, 20, b));
    const before = new THREE.Box3().setFromObject(root);
    const out = optimizeModel(root, { simple: false, far: false });
    expect(meshes(out).map((m) => [m.material, triangles(m.geometry)])).toEqual([[a, 24], [b, 12]]);
    expect(new THREE.Box3().setFromObject(out).equals(before)).toBe(true);
  });

  test("a mirrored part keeps facing outwards", () => {
    const root = new THREE.Group();
    const m = box(1, 0, new THREE.MeshStandardMaterial());
    m.scale.x = -1;
    root.add(m);
    const g = meshes(optimizeModel(root, { simple: false, far: false }))[0].geometry;
    const [p, i] = [g.getAttribute("position"), g.index!];
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i.getX(k)));
    const n = new THREE.Triangle(v[0], v[1], v[2]).getNormal(new THREE.Vector3());
    expect(n.dot(v[0])).toBeGreaterThan(0);
  });

  test("simple: flat colours end in one lit and one glowing mesh, glass stays apart", () => {
    const root = new THREE.Group();
    root.add(
      box(1, 0, new THREE.MeshStandardMaterial({ color: 0xff0000, metalness: 0 })),
      box(1, 2, new THREE.MeshStandardMaterial({ color: 0x00ff00, metalness: 0 })),
      box(1, 4, new THREE.MeshStandardMaterial({ color: 0, emissive: 0x0000ff, emissiveIntensity: 2 })),
      box(1, 6, new THREE.MeshStandardMaterial({ transparent: true })),
    );
    const out = meshes(optimizeModel(root, { simple: true, far: false }));
    expect(out.map((m) => m.material.type).sort()).toEqual(["MeshBasicMaterial", "MeshLambertMaterial", "MeshLambertMaterial"]);
    const lit = out.find((m) => m.name === "lit")!.geometry.getAttribute("color");
    expect([lit.getX(0), lit.getY(0), lit.getX(24), lit.getY(24)]).toEqual([1, 0, 0, 1]);
    expect(out.find((m) => m.name === "glow")!.geometry.getAttribute("color").getZ(0)).toBe(2);
  });
});

test("solidsOf tells separate boxes apart", () => {
  const root = new THREE.Group();
  const m = new THREE.MeshStandardMaterial();
  root.add(box(1, 0, m), box(3, 10, m));
  const { box: boxes } = solidsOf(meshes(optimizeModel(root, { simple: false, far: false }))[0].geometry);
  expect([...boxes.values()].map((b) => b.getSize(new THREE.Vector3()).x)).toEqual([1, 3]);
});

test("the far version drops the small solids, and exists only when that saves enough", () => {
  const m = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  root.add(box(5, 0, m));
  for (let i = 0; i < 50; i++) root.add(box(1, 10 + i * 2, m));
  const g = meshes(optimizeModel(root, { simple: false, far: false }))[0].geometry;
  expect(triangles(farGeometry(g, 2)!)).toBe(12);
  expect(farGeometry(g, 0.5)).toBeNull(); // nothing to drop
  expect(farGeometry(new THREE.BoxGeometry(1, 1, 1), 0.5)).toBeNull(); // too small to matter
});

test("the far version stays out of userData, which every clone would copy through JSON", () => {
  const m = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  root.add(box(5, 0, m));
  for (let i = 0; i < 50; i++) root.add(box(1, 10 + i * 2, m));
  const [far] = meshes(optimizeModel(root, { simple: false, far: true }));
  expect(triangles(farOf(far)!)).toBe(12);
  expect(far.userData).toEqual({});
  const [plain] = meshes(optimizeModel(root, { simple: false, far: false }));
  expect(farOf(plain)).toBeNull();
});
