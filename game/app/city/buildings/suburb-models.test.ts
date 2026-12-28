import { beforeAll, describe, expect, test } from "bun:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ASSETS, type AssetKey } from "../config/assets";
import { BUILDINGS, DESTRUCTIBLE } from "../config/buildings";
import { EXPLOSIONS } from "../config/explosions";
import { blastDamage, isUnder, reach } from "./building";
import { createFall } from "./fall";
import { prepareFractured, type Fractured } from "./fractured";

// The fractured models of the suburb (art/buildings/fracture_suburb.py) with the real physics.
const MODELS = [
  { id: "house_01", size: [13, 3.75, 9] },
  { id: "house_02", size: [13, 6.8, 9] },
  { id: "house_03", size: [4.75, 9.9, 14.95] },
  { id: "market_01", size: [8, 6.8, 10.2] },
  { id: "workshop_01", size: [8, 6.8, 11] },
  { id: "mansion_01", size: [30, 9.85, 28.28], most: 110, triangles: 34000 },
] as const satisfies { id: AssetKey; size: readonly number[]; most?: number; triangles?: number }[];

describe.each(MODELS)("the pieces of $id", ({ id, size, ...limits }) => {
  let model: Fractured;
  let root: THREE.Group;
  beforeAll(async () => {
    await RAPIER.init();
    const file = readFileSync(`public/buildings/${id}/collapse.glb`);
    root = (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, "")).scene;
    model = prepareFractured(root);
  });
  const play = (watch?: (fall: ReturnType<typeof createFall>) => void) => {
    const fall = createFall(RAPIER, model.blocks, { ...BUILDINGS.fall, ...DESTRUCTIBLE[id]!.fall });
    while (!fall.done()) {
      fall.update(1 / 60);
      watch?.(fall);
    }
    fall.dispose();
    return fall;
  };

  test("are as big as the whole one, painted, in one draw call and not too many", () => {
    model.size.toArray().forEach((v, i) => expect(Math.abs(v - size[i])).toBeLessThan(0.25));
    expect(model.parts.length).toBe(1);
    expect(model.parts[0].geometry.hasAttribute("color")).toBe(true);
    expect((model.parts[0].material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    expect(model.blocks.length).toBeGreaterThan(30);
    expect(model.blocks.length).toBeLessThan("most" in limits ? limits.most : 86);
  });
  test("face outwards on every side", () => {
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    root.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      const p = m.geometry.getAttribute("position");
      const index = m.geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, index.getX(i + k)));
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        expect(normal.dot(a.add(b).add(c))).toBeGreaterThan(0); // away from the middle of the piece
      }
    });
  });
  test("fall flat, near their lot, and not through the ground", () => {
    const [w, h, d] = size;
    const [local, turn, half] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    const spots = [-0.35, 0, 0.35].flatMap((i) => [-0.35, 0, 0.35].map((k) => ({ x: i * w, z: k * d, hit: false })));
    let slowest = 0;
    let last = performance.now();
    const fall = play((f) => {
      slowest = Math.max(slowest, performance.now() - last);
      const fast = f.blocks.filter((b) => b.speed > BUILDINGS.crush.minSpeed);
      if (f.time() > 0.6) for (const s of spots) s.hit ||= fast.some((b) => isUnder(b, s.x, s.z, 0.4, local, turn, BUILDINGS.onRoof.rubble));
      last = performance.now();
    });
    const tops = fall.blocks.map((b) => b.position.y + reach(b, half).y).sort((p, q) => p - q);
    const far = Math.max(...fall.blocks.map((b) => Math.max(Math.abs(b.position.x) - w / 2, Math.abs(b.position.z) - d / 2)));
    if (process.env.SHOW) console.log(id, "pieces", tops.length, "median top", tops[tops.length >> 1].toFixed(2), "highest", tops.at(-1)!.toFixed(2), "outside", far.toFixed(1), "time", fall.time().toFixed(1), "hit", spots.filter((s) => s.hit).length, "of 9, slowest step", slowest.toFixed(1), "ms");
    if (process.env.DUMP) writeFileSync(`${process.env.DUMP}/${id}.json`, JSON.stringify(fall.blocks.map((b) => [b.block.id, b.position.toArray(), b.rotation.toArray()])));
    expect(tops.at(-1)!).toBeLessThan(Math.max(3.2, h * 0.5));
    expect(tops[tops.length >> 1]).toBeLessThan(1.6);
    expect(far).toBeLessThan(h + 4);
    for (const b of fall.blocks) expect(b.position.y).toBeGreaterThan(-0.3);
  });
  test("come down the same way every time", () => {
    expect(play().blocks.map((b) => b.position.toArray())).toEqual(play().blocks.map((b) => b.position.toArray()));
  });
  test("are described in the metadata", () => {
    expect(existsSync(`public/buildings/${id}/metadata.json`)).toBe(true);
    const data = JSON.parse(readFileSync(`public/buildings/${id}/metadata.json`, "utf8"));
    expect(data.blocks.map((b: { id: string }) => b.id).sort()).toEqual(model.blocks.map((b) => b.id).sort());
  });
});

// The whole ones (art/buildings/export_suburb.py), read without a browser: only their description, not the textures.
describe.each(MODELS)("the whole $id", ({ id, size, ...limits }) => {
  type Gltf = { accessors: { min?: number[]; max?: number[]; count: number }[]; meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]; materials: { name: string; emissiveTexture?: object; pbrMetallicRoughness: { baseColorTexture?: object } }[]; images: { mimeType: string }[] };
  const file = readFileSync(`public/3D/${ASSETS[id].file}.glb`);
  const gltf: Gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8"));
  const parts = gltf.meshes.flatMap((m) => m.primitives);
  const box = new THREE.Box3();
  for (const p of parts) {
    const { min, max } = gltf.accessors[p.attributes.POSITION];
    box.expandByPoint(new THREE.Vector3(...min!)).expandByPoint(new THREE.Vector3(...max!));
  }
  test("is as big as ASSETS says, with its walls where the broken one has them", () => {
    const { w, d, h, solids } = ASSETS[id];
    const s = box.getSize(new THREE.Vector3());
    expect(Math.abs(s.x - w)).toBeLessThan(0.06);
    expect(Math.abs(s.y - h)).toBeLessThan(0.06);
    expect(Math.abs(s.z - d)).toBeLessThan(0.06);
    const walls = { x: [0, 0], d: [0, 0] }; // around all that is not a ledge
    for (const i of [0, 1]) for (const key of ["x", "d"] as const) walls[key][i] = (i ? Math.max : Math.min)(...solids!.filter((q) => !q.ledge).map((q) => q[key][i]));
    const middle = (box.min.x + box.max.x) / 2;
    expect(Math.abs(walls.x[0] + middle + size[0] / 2)).toBeLessThan(0.8); // the narrow one leans, and its broken version is measured from foot to roof
    const depth = walls.d[1] - walls.d[0];
    expect(Math.abs(box.max.z - walls.d[0] - depth / 2)).toBeLessThan(0.06); // the middle of its walls is the origin
  });
  test("is two draw calls: its walls with textures that also glow, and details without any", () => {
    expect(parts.length).toBe(2);
    const [body, details] = ["Suburb_Body", "Suburb_Details"].map((n) => gltf.materials.findIndex((m) => m.name === n));
    expect(gltf.materials[body].emissiveTexture).toBeDefined(); // the light tiers keep the textures of what glows only
    expect(gltf.materials[body].pbrMetallicRoughness.baseColorTexture).toBeDefined();
    expect(parts.find((p) => p.material === details)!.attributes.COLOR_0).toBeDefined();
    expect(parts.reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0)).toBeLessThan("triangles" in limits ? limits.triangles : 14000);
    for (const i of gltf.images) expect(i.mimeType).toBe("image/webp");
  });
});

test("a missile brings a house down, a shop takes two and the mansion three", () => {
  const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 5, z: 8 } };
  const one = blastDamage(box, { x: 5, y: 2, z: -0.2 }, EXPLOSIONS.missile);
  const missiles = (id: AssetKey) => Math.ceil(DESTRUCTIBLE[id]!.health / one);
  expect([missiles("house_01"), missiles("house_02"), missiles("market_01"), missiles("mansion_01")]).toEqual([1, 1, 2, 3]);
});
