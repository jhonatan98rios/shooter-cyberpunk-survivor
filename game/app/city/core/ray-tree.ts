import * as THREE from "three";

// Quick rays against models that never change shape. Three.js tests every triangle of every instance whose sphere the ray
// goes through, which for a street of houses is tens of thousands per shot. Here the triangles of a geometry are sorted
// once into a tree of boxes, and a ray only looks into the boxes it goes through. Same hit, same normal.
// Unlike Three.js it gives only the nearest hit of a mesh: nobody asks for the ones behind.

const LEAF = 6; // triangles in a box that is not split any more
const MIN_TRIANGLES = 64; // fewer: not worth a tree

type Tree = {
  bounds: Float32Array; // six per node: low x y z, high x y z
  first: Uint32Array; // a leaf: its first place in `order`; else its left child, the right one comes right after
  count: Uint32Array; // triangles in a leaf; 0: not a leaf
  corners: Float32Array; // nine per triangle, in the order of the leaves
  order: Uint32Array; // which triangle of the geometry it is
};

const trees = new WeakMap<THREE.BufferGeometry, Tree>();

function treeOf(g: THREE.BufferGeometry): Tree {
  const known = trees.get(g);
  if (known) return known;
  const pos = g.getAttribute("position");
  const index = g.index;
  const n = Math.floor((index ? index.count : pos.count) / 3);
  const all = new Float32Array(n * 9);
  const middle = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const v = index ? index.getX(t * 3 + k) : t * 3 + k;
      const at = t * 9 + k * 3;
      all[at] = pos.getX(v);
      all[at + 1] = pos.getY(v);
      all[at + 2] = pos.getZ(v);
    }
    for (let a = 0; a < 3; a++) middle[t * 3 + a] = (all[t * 9 + a] + all[t * 9 + 3 + a] + all[t * 9 + 6 + a]) / 3;
  }
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const bounds = new Float32Array(Math.max(1, 2 * n) * 6);
  const first = new Uint32Array(Math.max(1, 2 * n));
  const count = new Uint32Array(Math.max(1, 2 * n));
  let nodes = 1;
  const todo: [number, number, number][] = [[0, 0, n]]; // node, its triangles in `order`: from, to
  for (let job = todo.pop(); job; job = todo.pop()) {
    const [node, from, to] = job;
    const b = node * 6;
    bounds.fill(Infinity, b, b + 3);
    bounds.fill(-Infinity, b + 3, b + 6);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const t = order[i];
      for (let a = 0; a < 3; a++) {
        for (let k = 0; k < 9; k += 3) {
          const v = all[t * 9 + k + a];
          if (v < bounds[b + a]) bounds[b + a] = v;
          if (v > bounds[b + 3 + a]) bounds[b + 3 + a] = v;
        }
        const m = middle[t * 3 + a];
        if (m < lo[a]) lo[a] = m;
        if (m > hi[a]) hi[a] = m;
      }
    }
    const size = hi.map((v, a) => v - lo[a]);
    const axis = size.indexOf(Math.max(...size));
    let split = from;
    if (to - from > LEAF && size[axis] > 0) {
      const half = (lo[axis] + hi[axis]) / 2;
      for (let i = from; i < to; i++) {
        if (middle[order[i] * 3 + axis] >= half) continue;
        const t = order[i];
        order[i] = order[split];
        order[split++] = t;
      }
    }
    if (split === from || split === to) {
      first[node] = from;
      count[node] = to - from;
      continue;
    }
    first[node] = nodes;
    todo.push([nodes, from, split], [nodes + 1, split, to]);
    nodes += 2;
  }
  const corners = new Float32Array(n * 9);
  order.forEach((t, i) => corners.set(all.subarray(t * 9, t * 9 + 9), i * 9));
  const tree = { bounds: bounds.slice(0, nodes * 6), first: first.slice(0, nodes), count: count.slice(0, nodes), corners, order };
  trees.set(g, tree);
  return tree;
}

const stack: number[] = [];

// The nearest triangle on the ray o + t d with near <= t <= far; its place in the tree, or -1. found.t: how far.
// facing: 1 only triangles that face the ray, -1 only the others, 0 both.
const found = { t: 0 };
function nearest(tree: Tree, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, near: number, far: number, facing: number): number {
  const { bounds, first, count, corners } = tree;
  const ix = 1 / dx;
  const iy = 1 / dy;
  const iz = 1 / dz;
  let best = -1;
  let limit = far;
  stack.length = 0;
  stack.push(0);
  while (stack.length) {
    const node = stack.pop()!;
    const b = node * 6;
    let t0 = near;
    let t1 = limit;
    // one axis at a time. On a face of the box, along it, the products are NaN: the comparisons then leave t0 and t1 alone
    let a = (bounds[b] - ox) * ix;
    let c = (bounds[b + 3] - ox) * ix;
    if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    a = (bounds[b + 1] - oy) * iy;
    c = (bounds[b + 4] - oy) * iy;
    if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    a = (bounds[b + 2] - oz) * iz;
    c = (bounds[b + 5] - oz) * iz;
    if (a > c) [a, c] = [c, a];
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1 + 1e-5 * Math.abs(t1) + 1e-6) continue;
    const n = count[node];
    if (!n) {
      stack.push(first[node], first[node] + 1);
      continue;
    }
    for (let i = first[node]; i < first[node] + n; i++) {
      const p = i * 9;
      const ax = corners[p];
      const ay = corners[p + 1];
      const az = corners[p + 2];
      const e1x = corners[p + 3] - ax;
      const e1y = corners[p + 4] - ay;
      const e1z = corners[p + 5] - az;
      const e2x = corners[p + 6] - ax;
      const e2y = corners[p + 7] - ay;
      const e2z = corners[p + 8] - az;
      const px = dy * e2z - dz * e2y;
      const py = dz * e2x - dx * e2z;
      const pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz; // positive: it faces the ray
      if (det === 0 || det * facing < 0) continue;
      const sx = ox - ax;
      const sy = oy - ay;
      const sz = oz - az;
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y;
      const qy = sz * e1x - sx * e1z;
      const qz = sx * e1y - sy * e1x;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (t < near || t > limit) continue;
      limit = t;
      best = i;
    }
  }
  found.t = limit;
  return best;
}

const world = new THREE.Matrix4();
const back = new THREE.Matrix4();
const from = new THREE.Vector3();
const dir = new THREE.Vector3();
const sphere = new THREE.Sphere();
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();

function quickRaycast(this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const g = this.geometry;
  const { ray, near, far } = raycaster;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const tree = treeOf(g);
  const { side } = this.material as THREE.Material;
  const facing = side === THREE.DoubleSide ? 0 : side === THREE.BackSide ? -1 : 1;
  const many = this instanceof THREE.InstancedMesh ? this : null;
  let limit = far;
  let hit: THREE.Intersection | null = null;
  for (let id = 0; id < (many?.count ?? 1); id++) {
    world.copy(this.matrixWorld);
    if (many) {
      many.getMatrixAt(id, back);
      world.multiply(back);
    }
    sphere.copy(g.boundingSphere!).applyMatrix4(world);
    from.subVectors(sphere.center, ray.origin);
    const along = from.dot(ray.direction);
    if (from.lengthSq() - along * along > sphere.radius ** 2 || along - sphere.radius > limit || along + sphere.radius < near) continue;
    back.copy(world).invert();
    // not made a unit vector again: so t stays in metres of the world
    from.copy(ray.origin).applyMatrix4(back);
    const e = back.elements;
    const d = ray.direction;
    dir.set(e[0] * d.x + e[4] * d.y + e[8] * d.z, e[1] * d.x + e[5] * d.y + e[9] * d.z, e[2] * d.x + e[6] * d.y + e[10] * d.z);
    const i = nearest(tree, from.x, from.y, from.z, dir.x, dir.y, dir.z, near, limit, facing);
    if (i < 0) continue;
    limit = found.t;
    const t = tree.order[i];
    const corner = (k: number) => (g.index ? g.index.getX(t * 3 + k) : t * 3 + k);
    const face = { a: corner(0), b: corner(1), c: corner(2), normal: new THREE.Vector3(), materialIndex: 0 };
    THREE.Triangle.getNormal(A.fromArray(tree.corners, i * 9), B.fromArray(tree.corners, i * 9 + 3), C.fromArray(tree.corners, i * 9 + 6), face.normal);
    hit = { distance: limit, point: ray.at(limit, new THREE.Vector3()), object: this, face, faceIndex: t };
    if (many) hit.instanceId = id;
  }
  if (hit) hits.push(hit);
}

// Every mesh under `root` with enough triangles gets quick rays. Its geometry must not change afterwards; it may move.
export function quickRays(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh || o instanceof THREE.BatchedMesh || Array.isArray(o.material)) return;
    if (o.raycast !== THREE.Mesh.prototype.raycast && o.raycast !== THREE.InstancedMesh.prototype.raycast) return; // light cones: rays go through them
    const g = o.geometry as THREE.BufferGeometry;
    const n = (g.index?.count ?? g.getAttribute("position")?.count ?? 0) / 3;
    if (n < MIN_TRIANGLES || g.drawRange.count !== Infinity || Object.keys(g.morphAttributes).length) return;
    treeOf(g);
    o.raycast = quickRaycast;
  });
}
