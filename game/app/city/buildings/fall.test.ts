import { beforeAll, describe, expect, test } from "bun:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BUILDINGS, DESTRUCTIBLE } from "../config/buildings";
import { ASSETS } from "../config/assets";
import { reach } from "./building";
import { createFall } from "./fall";
import { createRubble, prepareFractured, type Fractured } from "./fractured";

// The real models and the real physics, without a browser.
async function load(url: string): Promise<Fractured> {
  const file = Buffer.from(readFileSync(`public${url}`));
  // There is nothing to decode pictures with here: the materials go without them.
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.toString("utf8", 20, 20 + length));
  for (const m of json.materials) {
    delete m.emissiveTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
    delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
  }
  file.write(JSON.stringify(json).padEnd(length), 20);
  const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, "");
  return prepareFractured(gltf.scene);
}

describe.each([
  { asset: "brutalist", blocks: 37, left: 0.6, deep: 1, less: 2.5 }, // left: the most of its height that may be left of it; deep: m its blocks may reach into the ground; less: m it may be smaller than the whole one, without masts and balconies
  { asset: "money_tower", blocks: 55, left: 0.35, deep: 1, less: 2.5 },
  { asset: "tower", blocks: 48, left: 0.5, deep: 1, less: 2.5 },
  { asset: "bank", blocks: 59, left: 0.45, deep: 4, less: 3.1 },
  { asset: "building", blocks: 24, left: 0.6, deep: 2, less: 8 },
  { asset: "police", blocks: 36, left: 0.7, deep: 3, less: 7.1 },
  { asset: "soviet", blocks: 52, left: 0.65, deep: 3, less: 5.5 },
  { asset: "neon_mall", blocks: 48, left: 0.6, deep: 3, less: 6 },
  { asset: "construction", blocks: 30, left: 0.5, deep: 3, less: 13.7 },
  { asset: "fastfood", blocks: 33, left: 0.45, deep: 3, less: 5.5 },
  { asset: "grocery", blocks: 36, left: 0.65, deep: 3, less: 9.6 },
] as const)("the fall of the $asset", ({ asset, blocks, left, deep, less }) => {
  let model: Fractured;
  beforeAll(async () => {
    await RAPIER.init();
    model = await load(DESTRUCTIBLE[asset]!.model);
  });
  const play = (place = new THREE.Matrix4(), solids: THREE.Box3[] = []) => {
    const fall = createFall(RAPIER, model.blocks, { ...BUILDINGS.fall, ...DESTRUCTIBLE[asset]!.fall }, place, solids);
    while (!fall.done()) fall.update(1 / 59);
    fall.dispose();
    return fall;
  };

  test("it is as big as the whole building, less the things on its walls", () => {
    const { w, d, h } = ASSETS[asset];
    for (const missing of [w - model.size.x, h - model.size.y, d - model.size.z]) {
      expect(missing).toBeGreaterThan(-0.3);
      expect(missing).toBeLessThan(less);
    }
  });
  test("it has its blocks and few draw calls", () => {
    expect(model.blocks.length).toBe(blocks);
    expect(model.parts.length).toBeLessThanOrEqual(5);
  });
  test("nothing of it stays standing and nothing falls through the ground", () => {
    const size = new THREE.Vector3();
    for (const b of play().blocks) {
      const half = reach(b, size).y;
      expect(b.position.y + half).toBeLessThan(model.size.y * left);
      expect(b.position.y).toBeGreaterThan(-1);
    }
  });
  test("the same building comes down the same way every time", () => {
    expect(play().blocks.map((b) => b.position.toArray())).toEqual(play().blocks.map((b) => b.position.toArray()));
  });
  test("a wall across the street holds the blocks", () => {
    const wall = new THREE.Box3(new THREE.Vector3(-200, 0, 30), new THREE.Vector3(200, 200, 40));
    for (const b of play(new THREE.Matrix4(), [wall]).blocks) expect(b.position.z).toBeLessThan(31);
  });
  test("the ruin that bullets hit is where the blocks are drawn", () => {
    const fall = play(new THREE.Matrix4().makeTranslation(100, 0, 50));
    const rubble = createRubble(model, false);
    rubble.show(fall.blocks);
    const box = new THREE.Box3().setFromObject(rubble.settle());
    expect(box.min.y).toBeGreaterThan(-deep);
    for (const b of fall.blocks) expect(box.containsPoint(b.position)).toBe(true);
    rubble.dispose();
  });
});
