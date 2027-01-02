import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { OLD_CAR, OLD_TRUCK, PANAMERA, type CarType } from "../config/cars";
import { Car } from "./car";

type Node = { name: string; translation?: number[]; mesh?: number };
const read = (url: string) => {
  const file = readFileSync(`public${url}`);
  return { bytes: file.length, gltf: JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) };
};

// The models (art/buildings/export_suburb.py, art/cars/build_wreck.py), read without a browser.
describe.each([["old car", OLD_CAR], ["old truck", OLD_TRUCK]] as [string, CarType][])("the model of the %s", (_, type) => {
  const { bytes, gltf } = read(type.model!);
  const nodes = gltf.nodes as Node[];
  const box = (n: Node, axis: number) => (["min", "max"] as const).map((key) => gltf.accessors[gltf.meshes[n.mesh!].primitives[0].attributes.POSITION][key][axis] + (n.translation?.[axis] ?? 0));

  test("rolls on four wheels where its type says", () => {
    const wheels = Object.fromEntries(nodes.filter((n) => /^Wheel_[FR][LR]$/.test(n.name)).map((n) => [n.name, n]));
    expect(Object.keys(wheels).sort()).toEqual(["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]);
    const at = (name: string, axis: number) => wheels[name].translation![axis];
    expect(at("Wheel_FL", 2) - at("Wheel_RL", 2)).toBeCloseTo(type.wheelbase, 1);
    expect(at("Wheel_FL", 0)).toBeGreaterThan(0.5);
    expect(at("Wheel_FR", 0)).toBeLessThan(-0.5);
    for (const n of Object.values(wheels)) {
      expect(n.translation![1]).toBeCloseTo(type.wheelRadius, 2);
      expect(Math.abs(box(n, 1)[0])).toBeLessThan(0.01);
    }
  });
  test("is as long as its type says, with its load inside the hitbox", () => {
    const meshes = nodes.filter((n) => n.mesh !== undefined);
    expect(Math.max(...meshes.map((n) => box(n, 2)[1]))).toBeCloseTo(type.half.z, 1);
    expect(Math.min(...meshes.map((n) => box(n, 2)[0]))).toBeCloseTo(-type.half.z, 1);
    const load = nodes.find((n) => n.name === "Load")!;
    const { size, y } = type.load!;
    expect(Math.abs(y + size[1] / 2 - box(load, 1)[1])).toBeLessThan(0.2);
  });
  test("is light: seven draw calls, and a glow the light tiers keep the textures for", () => {
    expect(gltf.meshes.flatMap((m: { primitives: object[] }) => m.primitives).length).toBe(7);
    expect(gltf.materials.find((m: { name: string }) => m.name === "Suburb_Body").emissiveTexture).toBeDefined();
    expect(bytes).toBeLessThan(650_000);
  });
  test("its other colours are small pictures", () => {
    expect(nodes.some((n) => n.name === "Body")).toBe(true); // what they are painted on
    for (const url of type.skins!) expect(readFileSync(`public${url}`).length).toBeLessThan(200_000);
  });
  test("its wreck burns", () => {
    expect((read(type.wreck!).gltf.nodes as Node[]).map((n) => n.name).sort()).toEqual(["Fire", "Wreck"]);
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

test("only a car that carries its load is as high as the load", () => {
  for (const type of [OLD_CAR, OLD_TRUCK]) {
    const at = (load: boolean) => new Car(type, { x: 0, z: 0, yaw: 0 }, { skin: 0, load }).topAt({ x: 0, z: type.load!.z }, 9)!;
    expect(at(true)).toBeCloseTo(type.load!.y + type.load!.size[1] / 2, 5);
    expect(at(false)).toBeLessThan(at(true));
  }
});
