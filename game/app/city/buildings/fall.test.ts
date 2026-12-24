import { beforeAll, describe, expect, test } from "bun:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BUILDINGS } from "../config/buildings";
import { reach } from "./building";
import { createFall } from "./fall";
import { createRubble, prepareFractured, type Fractured } from "./fractured";

// The real model and the real physics, without a browser.
let model: Fractured;
beforeAll(async () => {
  await RAPIER.init();
  const file = readFileSync("public/buildings/commercial_01/collapse.glb");
  const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, "");
  model = prepareFractured(gltf.scene);
});

const play = (place = new THREE.Matrix4(), solids: THREE.Box3[] = []) => {
  const fall = createFall(RAPIER, model.blocks, BUILDINGS.fall, place, solids);
  while (!fall.done()) fall.update(1 / 59);
  fall.dispose();
  return fall;
};

describe("the fall of the tower", () => {
  test("it has its blocks and few draw calls", () => {
    expect(model.blocks.length).toBe(37);
    expect(model.parts.length).toBeLessThanOrEqual(5);
  });
  test("nothing of it stays standing and nothing falls through the ground", () => {
    const size = new THREE.Vector3();
    for (const b of play().blocks) {
      const half = reach(b, size).y;
      expect(b.position.y + half).toBeLessThan(model.size.y * 0.6);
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
    expect(box.min.y).toBeGreaterThan(-1);
    for (const b of fall.blocks) expect(box.containsPoint(b.position)).toBe(true);
    rubble.dispose();
  });
});
