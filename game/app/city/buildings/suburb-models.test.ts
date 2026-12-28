import { beforeAll, describe, expect, test } from "bun:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BUILDINGS, HOUSES } from "../config/buildings";
import { isUnder, reach } from "./building";
import { createFall } from "./fall";
import { prepareFractured, type Fractured } from "./fractured";

// The fractured models of the suburb (art/buildings/fracture_suburb.py) with the real physics. They are not on the map yet.
// grip: for their FallStyle. The higher ones need more of it than a house of one floor, or their pieces slide across the street.
const MODELS = [
  { id: "house_01", size: [13, 3.75, 9], grip: 0.02 },
  { id: "house_02", size: [13, 6.8, 9], grip: 0.15 },
  { id: "house_03", size: [4.75, 9.9, 14.95], grip: 0.15 },
  { id: "market_01", size: [8, 6.8, 10.2], grip: 0.15 },
  { id: "workshop_01", size: [8, 6.8, 11], grip: 0.15 },
] as const;

describe.each(MODELS)("the pieces of $id", ({ id, size, grip }) => {
  let model: Fractured;
  let root: THREE.Group;
  beforeAll(async () => {
    await RAPIER.init();
    const file = readFileSync(`public/buildings/${id}/collapse.glb`);
    root = (await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, "")).scene;
    model = prepareFractured(root);
  });
  const play = (watch?: (fall: ReturnType<typeof createFall>) => void) => {
    const fall = createFall(RAPIER, model.blocks, { ...BUILDINGS.fall, ...HOUSES.house.fall, grip });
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
    expect(model.blocks.length).toBeLessThan(86);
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
