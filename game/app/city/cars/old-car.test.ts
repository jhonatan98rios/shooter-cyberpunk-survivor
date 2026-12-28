import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { OLD_CAR, PANAMERA } from "../config/cars";
import { Car } from "./car";

type Node = { name: string; translation?: number[]; mesh?: number };
const read = (url: string) => {
  const file = readFileSync(`public${url}`);
  return { bytes: file.length, gltf: JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) };
};

// The models (art/buildings/export_suburb.py, art/cars/build_wreck.py), read without a browser.
describe("the model of the old car", () => {
  const { bytes, gltf } = read(OLD_CAR.model);
  const nodes = gltf.nodes as Node[];
  const box = (n: Node, axis: number) => (["min", "max"] as const).map((key) => gltf.accessors[gltf.meshes[n.mesh!].primitives[0].attributes.POSITION][key][axis] + (n.translation?.[axis] ?? 0));

  test("rolls on four wheels where its type says", () => {
    const wheels = Object.fromEntries(nodes.filter((n) => /^Wheel_[FR][LR]$/.test(n.name)).map((n) => [n.name, n]));
    expect(Object.keys(wheels).sort()).toEqual(["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]);
    const at = (name: string, axis: number) => wheels[name].translation![axis];
    expect(at("Wheel_FL", 2) - at("Wheel_RL", 2)).toBeCloseTo(OLD_CAR.wheelbase, 1);
    expect(at("Wheel_FL", 0)).toBeGreaterThan(0.5);
    expect(at("Wheel_FR", 0)).toBeLessThan(-0.5);
    for (const n of Object.values(wheels)) {
      expect(n.translation![1]).toBeCloseTo(OLD_CAR.wheelRadius, 2);
      expect(Math.abs(box(n, 1)[0])).toBeLessThan(0.01);
    }
  });
  test("is as long as its type says, with its load inside the hitbox", () => {
    const meshes = nodes.filter((n) => n.mesh !== undefined);
    expect(Math.max(...meshes.map((n) => box(n, 2)[1]))).toBeCloseTo(OLD_CAR.half.z, 1);
    expect(Math.min(...meshes.map((n) => box(n, 2)[0]))).toBeCloseTo(-OLD_CAR.half.z, 1);
    expect(Math.abs(new Car(OLD_CAR, { x: 0, z: 0, yaw: 0 }).roof.top - Math.max(...meshes.map((n) => box(n, 1)[1])))).toBeLessThan(0.1);
  });
  test("is light: six draw calls, and a glow the light tiers keep the textures for", () => {
    expect(gltf.meshes.flatMap((m: { primitives: object[] }) => m.primitives).length).toBe(6);
    expect(gltf.materials.find((m: { name: string }) => m.name === "Suburb_Body").emissiveTexture).toBeDefined();
    expect(bytes).toBeLessThan(600_000);
  });
  test("its wreck burns", () => {
    expect((read(OLD_CAR.wreck).gltf.nodes as Node[]).map((n) => n.name).sort()).toEqual(["Fire", "Wreck"]);
  });
});

test("the old car is slower than the sports car and breaks sooner", () => {
  const speed = (type: typeof OLD_CAR) => {
    const car = new Car(type, { x: 0, z: 0, yaw: 0 });
    for (let i = 0; i < 600; i++) car.drive(1 / 60, { throttle: 1, steer: 0, handbrake: false });
    return car.speed;
  };
  expect(speed(OLD_CAR)).toBeGreaterThan(20);
  expect(speed(OLD_CAR)).toBeLessThan(speed(PANAMERA) - 5);
  expect(OLD_CAR.health).toBeLessThan(PANAMERA.health);
});
