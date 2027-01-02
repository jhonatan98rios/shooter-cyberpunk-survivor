import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Car } from "../cars/car";
import { fallDamage } from "../cars/bike";
import { createDriving } from "../cars/driving";
import { createFleet } from "../cars/fleet";
import { BIKE, LOOSE_BIKES } from "../config/bikes";
import type { CarType } from "../config/cars";
import { OLD_TRUCK } from "../config/cars";
import { URUBU } from "../config/machines";
import type { Rect } from "../core/collision";
import { createHitWorld } from "../core/hits";
import { NAV } from "../maps/desert/plan";
import { createMovement } from "../player/movement";
import { Player } from "../player/player";
import type { MachineOpts } from "./parts";
import { createRiderSquad } from "./riders";

// From the shot that kills an Urubu to the player on his motorcycle, and off it again. Without a browser: the models are boxes.

const DT = 1 / 60;
const STILL = { forward: 0, strafe: 0, run: false };

const mesh = (name: string) => new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 1).translate(0, 0.9, 0), new THREE.MeshStandardMaterial({ name }));
const loader = {
  loadAsync: async (url: string) => {
    const scene = new THREE.Group();
    if (url === LOOSE_BIKES.rider) {
      const rider = mesh("player_rider");
      rider.name = "rider";
      rider.morphTargetDictionary = { wind: 0, lean: 1 };
      rider.morphTargetInfluences = [0, 0];
      scene.add(rider);
    } else scene.add(mesh(URUBU.bike), mesh("soldier_body"));
    return { scene };
  },
} as unknown as GLTFLoader;

const TRUCK: CarType = { ...OLD_TRUCK, model: undefined, wreck: undefined }; // not drawn

async function desert() {
  const world = new THREE.Scene();
  const hits = createHitWorld();
  const rects: Rect[] = [];
  const camera = new THREE.PerspectiveCamera();
  const player = new Player(camera, { onDamage() {}, onHeal() {}, onDeath() {} });
  const movement = createMovement(camera, rects);
  const blasts: THREE.Vector3[] = [];
  const rams: number[] = [];
  const offBike = (car: Car, speed: number) => {
    const damage = fallDamage(car, speed);
    if (damage === null) return;
    driving.fall();
    player.hurt(damage);
  };
  const fleet = createFleet({
    world, visitors: [{ type: BIKE, count: LOOSE_BIKES.most }, { type: TRUCK, count: 1 }], viewer: camera.position, hits, map: { onKerb: () => false, parkedCars: () => [] }, rects, poles: [], simpleMaterials: false, textureScale: 1, liveShadows: true,
    onHit() {},
    onCrash: (car, speed) => void (driving.car() === car && !car.broken && offBike(car, speed)),
    onExplode: (car) => void (driving.car() === car && player.kill()),
  });
  const driving = createDriving({ camera, fleet, player, movement, rects, onChange() {} });
  const riders = createRiderSquad({
    world, hits, rects, nav: NAV, target: player, feet: () => movement.feet(), fleet: () => fleet, driven: driving.car, dust: null, shine: new THREE.Color(), simpleMaterials: false, liveShadows: true,
    onCover() {}, explode: (at: THREE.Vector3) => void blasts.push(at.clone()), ram: (damage: number) => {
      rams.push(damage);
      if (driving.car()) player.takeDamage(damage);
    }, onKill() {},
    collide: (car: Car, speed: number) => void (driving.car() === car && offBike(car, speed)),
  } as unknown as MachineOpts);
  await Promise.all([fleet.load(loader), riders.load(loader)]);
  movement.enter(0, 300, 0);
  const step = (s: number, intent = STILL) => {
    for (let t = 0; t < s; t += DT) {
      if (driving.car()) driving.update(DT, intent);
      else {
        fleet.update(DT);
        movement.update(DT, STILL);
      }
      riders.update(DT);
    }
  };
  const shoot = () => {
    riders.spawn({ health: 1, damage: 1 });
    const body = riders.bodies().at(-1)!;
    expect(hits.damage(body, 1e6)?.killed).toBe(true);
  };
  const mount = () => {
    const bike = fleet.cars.at(-1)!;
    movement.enter(bike.x + 1, bike.z, 0);
    expect(driving.enter()).toBe(true);
    return bike;
  };
  const rider = () => world.getObjectByName("rider");
  return { world, hits, rects, player, movement, fleet, driving, riders, blasts, rams, step, shoot, mount, rider };
}

describe("the motorcycle of an Urubu", () => {
  test("shot, he falls off and it stays, whole and on its side", async () => {
    const d = await desert();
    d.shoot();
    d.step(3);
    const [bike] = d.fleet.cars;
    expect([d.fleet.cars.length, bike.type, bike.lying, bike.moving, bike.hp]).toEqual([1, BIKE, true, false, BIKE.health]);
    expect(Math.abs(bike.lean)).toBeGreaterThan(1.3);
    expect(d.blasts).toEqual([]);
  });
  test("killed by a car, it blows up and nothing is left to take", async () => {
    const d = await desert();
    d.riders.spawn({ health: 1, damage: 1 });
    const [b] = d.riders.alive();
    const [sin, cos] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    const car = d.fleet.spawn(BIKE, { x: b.x + sin * 1.8, z: b.z + cos * 1.8, yaw: b.yaw + Math.PI })!; // head on; anything that drives
    Object.assign(car, { vx: -sin * 15, vz: -cos * 15 });
    d.riders.update(DT);
    expect(b.dead).toBe(true);
    d.fleet.remove(car);
    for (let t = 0; t < 2; t += DT) d.riders.update(DT);
    expect([d.blasts.length, d.fleet.cars.length]).toEqual([1, 0]);
  });
  test("an Urubu who lives stays on it", async () => {
    const d = await desert();
    d.riders.spawn({ health: 1, damage: 1 });
    d.hits.damage(d.riders.bodies()[0], 10);
    d.step(1);
    expect([d.riders.alive().length, d.fleet.cars.length]).toEqual([1, 0]);
  });
  test("they hurt him more on foot than in a car, and one at a time; on a motorcycle they are all free", async () => {
    const d = await desert();
    for (let i = 0; i < 6; i++) d.riders.spawn({ health: 1, damage: 1 });
    let most = 0;
    for (let i = 0; i < 400; i++) {
      d.step(0.1);
      most = Math.max(most, d.riders.alive().filter((b) => b.mode === "charge").length);
    }
    expect(most).toBe(1);
    expect(d.rams.length).toBeGreaterThan(3);
    expect(d.rams.every((n) => n === URUBU.hit.onFoot)).toBe(true);
    d.fleet.spawn(BIKE, { x: d.player.position.x + 1, z: d.player.position.z, yaw: 0 });
    expect(d.driving.enter()).toBe(true);
    d.riders.update(DT);
    expect(d.riders.alive().every((b) => b.order === "free")).toBe(true);
  });
  test("they hurt his truck while it stands and while it drives, and none of them falls off or over", async () => {
    for (const forward of [0, 0.3]) {
      const d = await desert();
      for (let i = 0; i < 8; i++) d.riders.spawn({ health: 1, damage: 1 });
      const truck = d.fleet.spawn(TRUCK, { x: d.player.position.x + 1.5, z: d.player.position.z, yaw: 0 })!;
      expect(d.driving.enter()).toBe(true);
      for (let i = 0; i < 200; i++) {
        d.step(0.1, { ...STILL, forward: truck.speed < 4 ? forward : 0, strafe: forward });
        expect(d.riders.alive().filter((b) => b.down).length).toBe(0);
      }
      expect(d.riders.alive().length).toBe(8);
      expect(d.rams.length).toBeGreaterThan(4);
      expect(d.rams.every((n) => n === URUBU.hit.damage)).toBe(true);
      expect(TRUCK.health - truck.hp).toBeCloseTo(Math.min(TRUCK.health, d.rams.length * URUBU.hit.damage));
    }
  });
  test("run over at 55 km/h an Urubu dies and his motorcycle blows up, however tough he is; at 30 he gets up again", async () => {
    for (const [kmh, dies] of [[55, true], [30, false]] as const) {
      const d = await desert();
      const truck = d.fleet.spawn(TRUCK, { x: d.player.position.x + 1.5, z: d.player.position.z, yaw: 0 })!;
      expect(d.driving.enter()).toBe(true);
      d.riders.spawn({ health: 100, damage: 1 });
      const [b] = d.riders.alive();
      b.place({ x: truck.x, z: truck.z + 4 }, truck);
      truck.vz = kmh / 3.6;
      for (let i = 0; i < 12; i++) d.step(DT);
      expect([b.dead, b.down]).toEqual([dies, !dies]);
      d.step(2);
      expect(d.blasts.length).toBe(dies ? 1 : 0);
    }
  });
  test("they hurt him and his motorcycle, and do not throw him off it", async () => {
    const d = await desert();
    d.fleet.spawn(BIKE, { x: d.player.position.x + 1, z: d.player.position.z, yaw: 0 });
    expect(d.driving.enter()).toBe(true);
    const bike = d.driving.car()!;
    for (let i = 0; i < 4; i++) d.riders.spawn({ health: 1, damage: 1 });
    for (let i = 0; i < 300 && !d.rams.length; i++) d.step(0.1);
    expect(d.driving.car()).toBe(bike);
    expect([d.player.hp, bike.hp]).toEqual([d.player.stats.maxHp - URUBU.hit.onBike * d.rams.length, BIKE.health - URUBU.hit.onBike * d.rams.length]);
  });
  test("one shut in among ruins comes again from somewhere else", async () => {
    const d = await desert();
    d.riders.spawn({ health: 1, damage: 1 });
    const [b] = d.riders.alive();
    const [x, z] = [b.x, b.z];
    d.rects.push({ x0: x - 3, x1: x - 2, z0: z - 3, z1: z + 3 }, { x0: x + 2, x1: x + 3, z0: z - 3, z1: z + 3 }, { x0: x - 3, x1: x + 3, z0: z - 3, z1: z - 2 }, { x0: x - 3, x1: x + 3, z0: z + 2, z1: z + 3 });
    d.step(URUBU.stuck - 1);
    expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(3);
    d.step(6);
    expect(Math.hypot(b.x - x, b.z - z)).toBeGreaterThan(5);
  });
  test("there are never more than four", async () => {
    const d = await desert();
    for (let i = 0; i < 7; i++) {
      d.shoot();
      d.step(0.1);
    }
    expect(d.fleet.cars.length).toBe(LOOSE_BIKES.most);
  });
  test("the player takes it, sits on it and rides away; off it, it falls over", async () => {
    const d = await desert();
    d.shoot();
    d.step(2);
    expect(d.rider()).toBeUndefined();
    const bike = d.mount();
    const from = { x: bike.x, z: bike.z };
    d.step(2, { ...STILL, forward: 1 });
    expect(Math.hypot(bike.x - from.x, bike.z - from.z)).toBeGreaterThan(15);
    expect([bike.lying, Math.abs(bike.lean) < 0.05]).toEqual([false, true]);
    expect((d.rider() as THREE.Mesh).morphTargetInfluences![0]).toBeGreaterThan(0.5);
    d.driving.leave();
    d.step(2);
    expect([d.driving.car(), bike.lying, d.rider()]).toEqual([null, true, undefined]);
  });
  test("a shot hurts both", async () => {
    const d = await desert();
    d.shoot();
    d.step(1);
    const bike = d.mount();
    const before = d.player.hp;
    d.player.takeDamage(20);
    expect([d.player.hp, bike.hp]).toEqual([before - 20, BIKE.health - 20]);
  });
  test("it blows up with him on it, and he dies", async () => {
    const d = await desert();
    d.shoot();
    d.step(1);
    d.mount().takeDamage(1e6);
    d.step(DT);
    expect(d.player.alive).toBe(false);
  });
  test("a strong crash throws him off, and he can take it again", async () => {
    const d = await desert();
    d.shoot();
    d.step(2);
    const bike = d.mount();
    bike.yaw = 0;
    d.step(0.5);
    d.rects.push({ x0: bike.x - 20, x1: bike.x + 20, z0: bike.z + 40, z1: bike.z + 42 });
    d.step(4, { ...STILL, forward: 1 });
    expect(d.driving.car()).toBeNull();
    expect(d.player.stats.maxHp - d.player.hp).toBeWithin(10, 50);
    expect([bike.lying, bike.broken]).toEqual([true, false]);
    expect(d.movement.position()[1]).toBeLessThan(d.rects[0].z0);
    d.mount();
    expect(bike.lying).toBe(false);
  });
});
