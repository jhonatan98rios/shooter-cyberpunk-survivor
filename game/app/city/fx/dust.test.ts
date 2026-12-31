import { expect, test } from "bun:test";
import * as THREE from "three";
import { DUST } from "../config/dust";
import { createDust } from "./dust";

const DT = 1 / 30;
const camera = new THREE.PerspectiveCamera();
// How many clouds hang in the air after a walk at this speed.
function walk(speed: number, s: number) {
  const world = new THREE.Scene();
  const dust = createDust(world, false);
  const who = {};
  for (let t = 0; t < s; t += DT) {
    dust.trail(who, { x: t * speed, z: 0 }, DUST.walker);
    dust.update(DT, camera);
  }
  return ((world.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount;
}

test("who walks raises sand, the faster the more; who stands does not", () => {
  expect(walk(0, 3)).toBe(0);
  expect(walk(1, 3)).toBe(0);
  expect(walk(3, 3)).toBeGreaterThan(1);
  expect(walk(8, 3)).toBeGreaterThan(walk(3, 3));
});
test("nobody leaves a trail where he did not go", () => {
  const world = new THREE.Scene();
  const dust = createDust(world, true);
  const who = {};
  dust.trail(who, { x: 0, z: 0 }, DUST.car);
  dust.update(DT, camera);
  dust.trail(who, { x: 90, z: 0 }, DUST.car);
  dust.update(DT, camera);
  expect((world.children[0] as THREE.Mesh).visible).toBe(false);
});
