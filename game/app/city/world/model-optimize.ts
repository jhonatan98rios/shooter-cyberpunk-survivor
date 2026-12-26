import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toLambert } from "../core/simple-materials";

// Makes a building model cheap to draw, once, at load. A model is 3 to 63 meshes and every one is a draw
// call, so the parts are baked into model space and merged:
//
//   always           parts that share a material become one mesh (nothing changes on screen)
//   far              a mesh with many small solids (air conditioners, stains, shelves) also gets a version without
//                    them, for buildings some way off. Read it with `farOf`; lots.ts swaps them by distance
//   simple           Lambert materials; every opaque part whose glow has no texture goes into one of two
//                    meshes with vertex colours: "lit" and "glow". Small tiling textures become their average
//                    colour. Only windows and signs (glow textures) and glass stay separate.

const FAR_MIN_SIZE = 2; // m: smaller solids are left out of the far version ...
const FAR_MIN_SIZE_GLOW = 0.6; // m: ... but lit windows and signs are seen from far away
const LOD_MIN_TRIANGLES = 500; // a mesh smaller than this has no far version
const LOD_MAX_KEEP = 0.75; // nor one that keeps more than this share of its triangles
const GLOW_BASE = 0.3; // share of a glowing part's own colour added to its glow

// Not in `userData`: Object3D.clone copies that through JSON, and lots.ts clones a model once per lot. Turning
// these geometries into text every time took more than half of the load.
const farGeometries = new WeakMap<THREE.Object3D, THREE.BufferGeometry>();

export const farOf = (mesh: THREE.Object3D): THREE.BufferGeometry | null => farGeometries.get(mesh) ?? null;

export type OptimizeOptions = { simple: boolean; far: boolean };

export function optimizeModel(root: THREE.Object3D, { simple, far }: OptimizeOptions): THREE.Group {
  let meshes = mergeByMaterial(root);
  if (simple) meshes = mergeByColor(meshes);
  if (far) {
    for (const m of meshes) {
      const e = m.material as THREE.MeshStandardMaterial;
      const glows = !e.emissive || e.emissive.getHex() !== 0; // unlit material: the merged glow mesh
      const geometry = farGeometry(m.geometry, glows ? FAR_MIN_SIZE_GLOW : FAR_MIN_SIZE);
      if (geometry) farGeometries.set(m, geometry);
    }
  }
  const out = new THREE.Group();
  if (meshes.length) out.add(...meshes);
  return out;
}

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

function mergeByMaterial(root: THREE.Object3D): Part[] {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { material: THREE.Material; name: string; geos: THREE.BufferGeometry[] }>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material as THREE.Material; // GLTFLoader gives every primitive its own mesh: never an array
    const g = compact(o.geometry, indexOf(o.geometry));
    g.applyMatrix4(o.matrixWorld);
    if (o.matrixWorld.determinant() < 0) flipWinding(g);
    // only geometries with the same attributes can be merged
    const layout = Object.entries(g.attributes).map(([n, a]) => `${n}${a.itemSize}`).sort().join();
    const key = `${material.uuid}|${layout}`;
    const group = groups.get(key) ?? { material, name: o.name, geos: [] };
    groups.set(key, group);
    group.geos.push(g);
  });
  return [...groups.values()].map(({ material, name, geos }) => named(new THREE.Mesh(merge(geos), material), name));
}

function mergeByColor(parts: Part[]): Part[] {
  const out: Part[] = [];
  const lit: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const m = p.material;
    if (!(m instanceof THREE.MeshStandardMaterial)) {
      out.push(p);
      continue;
    }
    if (m.transparent || m.emissiveMap) {
      out.push(named(new THREE.Mesh(p.geometry, toLambert(m)), p.name));
      continue;
    }
    const base = toLambert(m).color;
    if (m.map) base.multiply(averageColor(m.map));
    if (m.emissive.getHex() !== 0) glow.push(tint(p.geometry, base.multiplyScalar(GLOW_BASE).add(m.emissive.clone().multiplyScalar(m.emissiveIntensity)), false));
    else lit.push(tint(p.geometry, base, m.vertexColors));
  }
  if (lit.length) out.push(named(new THREE.Mesh(merge(lit), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), "lit"));
  if (glow.length) out.push(named(new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), "glow"));
  return out;
}

function named(mesh: Part, name: string): Part {
  mesh.name = name;
  return mesh;
}

function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = geos.length === 1 ? geos[0] : mergeGeometries(geos);
  if (!g) throw new Error("building parts could not be merged");
  return g;
}

function indexOf(g: THREE.BufferGeometry): ArrayLike<number> {
  return g.index ? g.index.array : Array.from({ length: g.getAttribute("position").count }, (_, i) => i);
}

// A copy with only the vertices `index` uses, as plain float attributes. Trimmed geometry (lots.ts) still
// carries the vertices of what was cut, and those would count in the bounding box.
function compact(g: THREE.BufferGeometry, index: ArrayLike<number>): THREE.BufferGeometry {
  const slot = new Int32Array(g.getAttribute("position").count).fill(-1);
  const used: number[] = [];
  const idx = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (slot[v] < 0) slot[v] = used.push(v) - 1;
    idx[i] = slot[v];
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const data = new Float32Array(used.length * a.itemSize);
    used.forEach((v, i) => {
      for (let c = 0; c < a.itemSize; c++) data[i * a.itemSize + c] = a.getComponent(v, c);
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function flipWinding(g: THREE.BufferGeometry) {
  const a = g.index!.array;
  for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]];
}

// Groups the vertices of a mesh into its separate solids (these models are heaps of loose boxes): `find` gives
// the solid of a vertex, `box` its bounding box. Vertices at the same place belong to the same solid.
export function solidsOf(g: THREE.BufferGeometry): { find: (vertex: number) => number; box: Map<number, THREE.Box3> } {
  const pos = g.getAttribute("position");
  const idx = indexOf(g);
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const first = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    const j = first.get(k);
    if (j === undefined) first.set(k, i);
    else parent[find(i)] = find(j);
  }
  for (let t = 0; t < idx.length; t += 3) {
    parent[find(idx[t])] = find(idx[t + 1]);
    parent[find(idx[t + 1])] = find(idx[t + 2]);
  }
  const box = new Map<number, THREE.Box3>();
  const v = new THREE.Vector3();
  for (let i = 0; i < idx.length; i++) {
    const r = find(idx[i]);
    let b = box.get(r);
    if (!b) box.set(r, (b = new THREE.Box3()));
    b.expandByPoint(v.fromBufferAttribute(pos, idx[i]));
  }
  return { find, box };
}

// The same mesh without its small solids, sharing the vertex data; null when that would save too little to be
// worth a second draw call.
export function farGeometry(g: THREE.BufferGeometry, minSize: number): THREE.BufferGeometry | null {
  const idx = indexOf(g);
  if (idx.length / 3 < LOD_MIN_TRIANGLES) return null;
  const { find, box } = solidsOf(g);
  const size = new THREE.Vector3();
  const big = new Map<number, boolean>();
  for (const [r, b] of box) {
    b.getSize(size);
    big.set(r, Math.max(size.x, size.y, size.z) >= minSize);
  }
  const keep: number[] = [];
  for (let t = 0; t < idx.length; t += 3) if (big.get(find(idx[t]))) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  if (!keep.length || keep.length > idx.length * LOD_MAX_KEEP) return null;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(keep);
  return out;
}

// Position, normal and one colour (times the colours it already had).
function tint(g: THREE.BufferGeometry, color: THREE.Color, keepOwn: boolean): THREE.BufferGeometry {
  const own = keepOwn ? g.getAttribute("color") : undefined;
  const n = g.getAttribute("position").count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    data[i * 3] = color.r * (own ? own.getX(i) : 1);
    data[i * 3 + 1] = color.g * (own ? own.getY(i) : 1);
    data[i * 3 + 2] = color.b * (own ? own.getZ(i) : 1);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", g.getAttribute("position"));
  out.setAttribute("normal", g.getAttribute("normal"));
  out.setAttribute("color", new THREE.BufferAttribute(data, 3));
  out.setIndex(g.index);
  return out;
}

// Average colour of a texture, linear.
function averageColor(t: THREE.Texture): THREE.Color {
  const S = 16;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(t.image as CanvasImageSource, 0, 0, S, S);
  const px = g.getImageData(0, 0, S, S).data;
  const sum = new THREE.Color(0, 0, 0);
  const one = new THREE.Color();
  for (let i = 0; i < px.length; i += 4) sum.add(one.setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, THREE.SRGBColorSpace));
  return sum.multiplyScalar(4 / px.length);
}
