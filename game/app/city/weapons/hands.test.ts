import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HANDS, WEAPONS } from "../config/weapons";
import { attachHands } from "./hands";
import type { WeaponType } from "./types";

// Checks the exported models: a weapon that breaks the rules in docs/viewmodel.md fails here.

const load = (url: string) => {
  const b = readFileSync(`${import.meta.dir}/../../../public${url}`);
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, "");
};
const hand = await load(HANDS.model);

for (const [name, type] of Object.entries(WEAPONS)) {
  test(`${name}: has its sockets and known finger poses`, async () => {
    const { scene } = await load(`${type.asset}.glb`);
    for (const empty of ["muzzle", "sight"]) expect(scene.getObjectByName(empty)).toBeDefined();
    const muzzle = scene.getObjectByName("muzzle")!.getWorldPosition(new THREE.Vector3());
    expect(muzzle.z).toBeLessThan(0); // the barrel points down -Z
    expect(attachHands(scene, hand).size).toBeGreaterThan(0); // throws on an unknown pose
  });
}

test("the left hand holds the pump and goes with it", async () => {
  for (const type of Object.values(WEAPONS) as WeaponType[]) {
    if (!type.pump) continue;
    const { scene } = await load(`${type.asset}.glb`);
    expect(scene.getObjectByName("shell")).toBeDefined();
    const pump = scene.getObjectByName("pump")!;
    const wrist = attachHands(scene, hand).get("L")!.root;
    const before = wrist.getWorldPosition(new THREE.Vector3());
    pump.position.z += type.pump.travel;
    expect(wrist.getWorldPosition(new THREE.Vector3()).z - before.z).toBeCloseTo(type.pump.travel, 5);
  }
});

test("the left hand mirrors the right one", () => {
  const weapon = new THREE.Group();
  for (const side of ["R", "L"]) {
    const socket = new THREE.Group();
    socket.name = `socket_${side}`;
    socket.userData.pose = "grip";
    weapon.add(socket);
  }
  const hands = attachHands(weapon, hand);
  weapon.updateMatrixWorld(true);
  const tip = (side: "R" | "L") => hands.get(side)!.root.getObjectByName("middle_3")!.getWorldPosition(new THREE.Vector3());
  const [r, l] = [tip("R"), tip("L")];
  expect(Math.abs(r.x)).toBeGreaterThan(0.001);
  expect(l.x).toBeCloseTo(-r.x, 5);
  expect(l.y).toBeCloseTo(r.y, 5);
  expect(l.z).toBeCloseTo(r.z, 5);
});

test("forearms point at the elbow on both sides, also when the weapon is turned", () => {
  const weapon = new THREE.Group();
  weapon.rotation.set(0.4, 0.7, -0.3);
  for (const side of ["R", "L"]) {
    const socket = new THREE.Group();
    socket.name = `socket_${side}`;
    socket.userData.pose = "support";
    weapon.add(socket);
  }
  const hands = attachHands(weapon, hand);
  weapon.updateMatrixWorld(true);
  for (const [side, h] of hands) {
    const elbow = new THREE.Vector3(...HANDS.elbow[side]);
    h.aimForearm(elbow);
    weapon.updateMatrixWorld(true);
    const forearm = h.root.getObjectByName("forearm")!;
    const wrist = forearm.getWorldPosition(new THREE.Vector3());
    const along = forearm.localToWorld(new THREE.Vector3(0, 0.1, 0)).sub(wrist).normalize();
    expect(along.dot(elbow.sub(wrist).normalize())).toBeCloseTo(1, 5);
  }
});

test("the forearm bends at the wrist without twisting it", async () => {
  for (const type of Object.values(WEAPONS)) {
    const { scene } = await load(`${type.asset}.glb`);
    for (const [side, h] of attachHands(scene, hand)) {
      const forearm = h.root.getObjectByName("forearm")!;
      const rest = forearm.quaternion.clone();
      scene.updateMatrixWorld(true);
      h.aimForearm(new THREE.Vector3(...HANDS.elbow[side]));
      const turn = forearm.quaternion.clone().multiply(rest.clone().invert());
      const along = new THREE.Vector3(0, 1, 0).applyQuaternion(rest);
      const twist = 2 * Math.atan2(new THREE.Vector3(turn.x, turn.y, turn.z).dot(along), turn.w);
      expect(Math.abs(twist)).toBeLessThan(0.01);
    }
  }
});
