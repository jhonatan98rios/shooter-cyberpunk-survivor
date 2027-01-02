import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CARS, type CarType } from "../config/cars";
import type { Rect } from "../core/collision";
import { groundAt, groundNormal } from "../core/ground";
import type { HitWorld } from "../core/hits";
import { angleDiff } from "../core/math";
import { simplifyMaterials } from "../core/simple-materials";
import { radialTexture, shrinkBaked, shrinkTexture } from "../core/textures";
import { disposeObject } from "../core/three-utils";
import { KERB_H } from "../config/world";
import { hop, tilt } from "./bike";
import { Car, runOverDamage, type Look, type Pose } from "./car";
import { createDamageFx } from "./damage-fx";
import { moveCars, type Drivers } from "./motion";
import type { CityMap } from "../maps/types";

// Every car in the city: loads the models, parks those of the map, moves the cars that roll and draws them all.
// Each part of a model is one InstancedMesh for all the cars of that type, so the draw calls do not depend on how many
// there are; every frame the cars in view are written into it. Broken cars use a second set, made from the wreck model.
// Cars of the types in `visitors` are not parked: they come and go during a run (spawn, remove).

export type Crash = { car: Car; speed: number; damage: number; push: { x: number; z: number } }; // speed, push: m/s

export type Fleet = {
  load: (loader: GLTFLoader) => Promise<void>;
  cars: readonly Car[]; // empty until loaded
  ground: (car: Car) => number; // m, how high it stands: on a kerb or not
  spawn: (type: CarType, pose: Pose, y?: number) => Car | null; // y: m, when it is in the air. One more on the street; null when all of its type are in use
  remove: (car: Car) => void; // takes one that spawn() gave away again
  reset: () => void; // every parked car back in its place, as new; the others are gone
  update: (dt: number, drivers?: Drivers) => void;
  nearest: (p: { x: number; z: number }) => Car | null; // the car the player could get into from here
  pushOut: (p: { x: number; z: number }, radius: number, slide?: number, reach?: number) => boolean; // keeps a person out of the cars (see Car.pushOut), but not out of one whose bonnet he can step or land on: up to `reach` m high
  under: (p: { x: number; z: number }, reach: number) => Car | null; // the car he stands on or falls onto there
  floor: (p: { x: number; z: number }, reach: number) => number; // m, the car he stands on or falls onto there; else the ground
  block: (p: { x: number; z: number }, radius: number) => void; // the same, but only out of the cars standing still
  runOver: (p: { x: number; z: number }, radius: number, dt: number, own?: { x: number; z: number }, but?: Car | null) => Crash | null; // the hit a person here took from a car in the last dt seconds; null if none, or too slow to hurt. own: his speed, if that counts (see Car.impact). but: not this car
  draw: (camera: THREE.Camera) => void; // once per frame, before rendering
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  visitors: readonly { type: CarType; count: number }[]; // types that spawn() can bring, and how many of each at once
  viewer: { x: number; z: number }; // live: only cars near it smoke
  hits: HitWorld; // bullets hit the cars: one hitbox each
  map: Pick<CityMap, "onKerb" | "parkedCars">;
  rects: Rect[]; // what cars crash into
  poles: Rect[]; // and lamp posts, which people walk past
  simpleMaterials: boolean;
  textureScale: number; // of the big textures of the old cars
  liveShadows: boolean; // cars cast real shadows; without, each has a dark spot under it
  onHit: (car: Car) => void; // the player shot one
  onCrash: (car: Car, speed: number, wall: boolean) => void; // one ran into another or into a wall, or was hit, at this speed (m/s)
  onExplode: (car: Car, at: THREE.Vector3) => void; // one ran out of health, whoever did it. at: its middle, valid during the call
};

// offset: null for the body, else where the wheel's centre is. broken: part of the wreck. fire: its flames.
// skin: only for the cars of this colour. load: only for those that carry it
type Part = { mesh: THREE.InstancedMesh; broken: boolean; offset: THREE.Vector3 | null; fire: boolean; skin: number | null; load: boolean };

// A type of car: its meshes, with room for `count` cars, and the shape of its hitbox without and with its load.
type Kind = { type: CarType; count: number; parts: Part[]; blob: THREE.InstancedMesh | null; hitGeo: { empty: THREE.BufferGeometry; loaded: THREE.BufferGeometry } };

const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
const LYING = 0.35; // m the bottom of a motorcycle on its side is lifted by
const VIEW_RADIUS = 6; // m around a car: with room for its shadow

export function createFleet({ world, visitors, viewer, hits, map, rects, poles, simpleMaterials, textureScale, liveShadows, onHit, onCrash, onExplode }: Opts): Fleet {
  const cars: Car[] = [];
  const parked = new Set<Car>();
  const heights = new Map<Car, number>(); // m, the ground under it, smoothed over the kerbs
  const heightOf = (car: Car) => heights.get(car) ?? 0;
  const under = (car: Car) => groundAt(car.x, car.z) + (map.onKerb(car.x, car.z) ? KERB_H : 0);
  // The highest bodywork over p that is not above `reach` m; the ground when there is none.
  const highest = (p: { x: number; z: number }, reach: number) => {
    const best: { car: Car | null; top: number } = { car: null, top: groundAt(p.x, p.z) };
    for (const car of cars) {
      if (car.lying) continue;
      if (Math.hypot(p.x - car.x, p.z - car.z) > VIEW_RADIUS) continue;
      const ground = heightOf(car);
      const top = car.topAt(p, reach - ground);
      if (top === null || ground + top <= best.top) continue;
      best.car = car;
      best.top = ground + top;
    }
    return best;
  };
  const kinds = new Map<CarType, Kind>();
  const hitboxes = new Map<Car, THREE.Mesh>();
  const solids = [rects, poles];
  const damageFx = createDamageFx(world);
  const models: THREE.Object3D[] = [];
  const skins: THREE.Material[] = []; // copies of a material of a model, each with its own colour texture
  let time = 0; // s, moves the flames
  const hitMat = new THREE.MeshBasicMaterial();

  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4();
  const wheel = new THREE.Matrix4();
  const flames = new THREE.Matrix4();
  const sphere = new THREE.Sphere(new THREE.Vector3(), VIEW_RADIUS);
  const euler = new THREE.Euler(0, 0, 0, "YXZ");

  const middle = new THREE.Vector3();
  const slope = new THREE.Vector3();
  const turn = new THREE.Quaternion();

  const place = (car: Car) => {
    const box = hitboxes.get(car)!;
    box.position.set(car.x, heights.get(car)!, car.z);
    const up = groundNormal(car.x, car.z, car.type.wheelbase / 2);
    box.quaternion.setFromUnitVectors(UP, slope.set(up.x, up.y, up.z)).multiply(turn.setFromAxisAngle(UP, car.yaw)); // as the ground slopes
    if (car.lean) box.quaternion.multiply(turn.setFromAxisAngle(AHEAD, -car.lean));
    if (car.lying) box.position.y += LYING;
    box.updateMatrixWorld(); // not in the scene: nothing else does it
  };

  // Flames: they stretch and lean, each car at its own moment.
  const flicker = ({ home }: Car) => {
    const F = CARS.flames;
    const t = time + (home.x + home.z) * 1.7;
    const tall = 1 + F.stretch * (0.6 * Math.sin(t * 11) + 0.4 * Math.sin(t * 17.3));
    return flames.set(1, F.sway * Math.sin(t * 5.1), 0, 0, 0, tall, 0, 0, 0, F.sway * Math.sin(t * 6.7), 1, 0, 0, 0, 0, 1);
  };

  // The cars of one state ("broken" or not) that are in view go to the front of the buffers.
  const fill = (parts: readonly Part[], broken: boolean, seen: readonly Car[]) => {
    const same = seen.filter((c) => c.broken === broken);
    for (const { mesh, broken: b, offset, fire, skin, load } of parts) {
      if (b !== broken) continue;
      const list = same.filter((c) => (skin === null || c.look.skin === skin) && (!load || c.look.load));
      list.forEach((car, i) => {
        m.copy(hitboxes.get(car)!.matrixWorld);
        if (offset) {
          euler.set(car.spin, offset.z > 0 ? -car.steer : 0, 0);
          m.multiply(wheel.makeRotationFromEuler(euler).setPosition(offset));
        }
        if (fire) m.multiply(flicker(car));
        mesh.setMatrixAt(i, m);
      });
      mesh.count = list.length;
      mesh.visible = list.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const inColour = (mat: THREE.Material, map: THREE.Texture) => {
    const m = mat.clone() as THREE.MeshStandardMaterial;
    const own = m.map!;
    map.flipY = own.flipY;
    map.colorSpace = own.colorSpace;
    map.wrapS = own.wrapS;
    map.wrapT = own.wrapT;
    map.anisotropy = own.anisotropy;
    m.map = map;
    skins.push(m);
    return m;
  };

  // Loads the models of a type, with room for `count` cars.
  const addKind = async (loader: GLTFLoader, type: CarType, count: number) => {
    const boxes = (list: CarType["hitbox"]) => mergeGeometries(list.map((b) => new THREE.BoxGeometry(...b.size).translate(0, b.y, b.z)));
    const hitGeo = { empty: boxes(type.hitbox), loaded: boxes(type.load ? [...type.hitbox, type.load] : type.hitbox) };
    if (!type.model || !type.wreck) return void kinds.set(type, { type, count, parts: [], blob: null, hitGeo });
    const textures = new THREE.TextureLoader(loader.manager);
    const [{ scene: whole }, { scene: wreck }, ...colours] = await Promise.all([loader.loadAsync(type.model), loader.loadAsync(type.wreck), ...(type.skins ?? []).map((url) => textures.loadAsync(url))]);
    for (const t of colours) shrinkTexture(t, textureScale);
    const parts: Part[] = [];
    const addPart = (o: THREE.Mesh, broken: boolean) => {
      const mat = o.material as THREE.Material;
      const fire = broken && o.name === "Fire";
      if (fire) (mat as THREE.MeshBasicMaterial).color.setScalar(CARS.flames.glow);
      const isWheel = [o, o.parent].some((n) => /^Wheel/.test(n?.name ?? "")); // the mesh or the node it hangs from
      const offset = isWheel ? new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) : null;
      o.geometry.applyMatrix4(o.matrixWorld);
      if (offset) o.geometry.translate(-offset.x, -offset.y, -offset.z); // it turns around its own centre
      const painted = !broken && o.name === "Body" && colours.length > 0;
      [mat, ...(painted ? colours.map((map) => inColour(mat, map)) : [])].forEach((look, skin) => {
        const mesh = new THREE.InstancedMesh(o.geometry, look, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; // draw() does it, car by car
        mesh.castShadow = liveShadows && !fire && !mat.transparent;
        mesh.receiveShadow = !fire;
        parts.push({ mesh, broken, offset, fire, skin: painted ? skin : null, load: !broken && o.name === "Load" });
        world.add(mesh);
      });
    };
    for (const scene of [whole, wreck]) {
      shrinkBaked(scene, textureScale);
      if (simpleMaterials) simplifyMaterials(scene);
      models.push(scene);
      scene.updateMatrixWorld(true);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) addPart(o, scene === wreck);
      });
    }
    let blob: THREE.InstancedMesh | null = null;
    if (!liveShadows) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: radialTexture(true), transparent: true, opacity: 0.8, depthWrite: false });
      blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(type.half.x * 3.6, type.half.z * 2.9).rotateX(-Math.PI / 2).translate(0, 0.04, 0), mat, count);
      blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      blob.frustumCulled = false;
      world.add(blob);
    }
    kinds.set(type, { type, count, parts, blob, hitGeo });
  };

  const add = (type: CarType, pose: Pose, look?: Look): Car => {
    const car = new Car(type, pose, look);
    const box = new THREE.Mesh(kinds.get(type)!.hitGeo[car.look.load ? "loaded" : "empty"], hitMat);
    cars.push(car);
    heights.set(car, under(car));
    hitboxes.set(car, box);
    place(car);
    hits.addHitbox(box, {
      part: "body",
      applyDamage: (amount) => {
        const r = car.takeDamage(amount);
        onHit(car);
        return r;
      },
    });
    return car;
  };

  const remove = (car: Car) => {
    const i = cars.indexOf(car);
    if (i < 0) return;
    cars.splice(i, 1);
    hits.removeHitbox(hitboxes.get(car)!);
    hitboxes.delete(car);
    heights.delete(car);
  };

  return {
    cars,
    ground: heightOf,
    async load(loader) {
      const places = map.parkedCars();
      const counts = new Map<CarType, number>();
      for (const { type } of places) counts.set(type, (counts.get(type) ?? 0) + 1);
      await Promise.all([...[...counts].map(([type, count]) => addKind(loader, type, count)), ...visitors.map((v) => addKind(loader, v.type, v.count))]);
      for (const { type, pose, look } of places) parked.add(add(type, pose, look));
    },
    spawn(type, pose, y) {
      const kind = kinds.get(type);
      if (!kind || cars.filter((c) => c.type === type).length >= kind.count) return null;
      const car = add(type, pose);
      if (y !== undefined) heights.set(car, Math.max(y, under(car)));
      return car;
    },
    remove,
    reset() {
      damageFx.clear();
      for (const car of cars.filter((c) => !parked.has(c))) remove(car);
      for (const car of cars) {
        car.reset();
        heights.set(car, under(car));
        place(car);
      }
    },
    update(dt, drivers) {
      dt = Math.min(dt, 0.05);
      time += dt;
      const bikes = cars.filter((c) => c.type.bike).map((car) => ({ car, yaw: car.yaw }));
      for (const car of moveCars(dt, cars, solids.flat(), drivers, onCrash)) {
        if (car.type.bike) continue;
        const y = heights.get(car)!;
        heights.set(car, y + (under(car) - y) * (1 - Math.exp(-14 * dt)));
        place(car);
      }
      for (const { car, yaw } of bikes) {
        heights.set(car, hop(car, heights.get(car)!, under(car), dt));
        tilt(car, angleDiff(yaw, car.yaw), dt);
        place(car);
      }
      // a car broken by one of these explosions blows up in the next frame
      for (const car of cars.filter((c) => c.explode())) onExplode(car, middle.set(car.x, heights.get(car)! + CARS.explosionHeight, car.z));
      damageFx.update(dt, cars, (c) => heights.get(c)!, viewer);
    },
    nearest(p) {
      let best: Car | null = null;
      let bestD: number = CARS.enterDistance;
      for (const car of cars) {
        if (car.broken || car.occupied) continue;
        const d = car.distanceTo(p);
        if (d <= bestD) {
          bestD = d;
          best = car;
        }
      }
      return best;
    },
    pushOut(p, radius, slide, reach = 0) {
      let hit = false;
      for (const car of cars) if (!car.lying && heightOf(car) + car.hullTop > reach) hit = car.pushOut(p, radius, slide) || hit;
      return hit;
    },
    under: (p, reach) => highest(p, reach).car,
    floor: (p, reach) => highest(p, reach).top,
    block(p, radius) {
      for (const car of cars) if (!car.moving && !car.lying) car.pushOut(p, radius);
    },
    runOver(p, radius, dt, own, but) {
      for (const car of cars) {
        if (car.lying || car === but) continue;
        const speed = car.impact(p, radius, dt, own);
        const damage = runOverDamage(speed);
        if (damage > 0) return { car, speed, damage, push: car.shove(p) };
      }
      return null;
    },
    draw(camera) { // also with no car on the map: the models wait at the origin until this hides them
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(m.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse));
      const seen = cars.filter((c) => frustum.intersectsSphere(sphere.set(sphere.center.set(c.x, heightOf(c) + 0.7, c.z), VIEW_RADIUS)));
      for (const { type, parts, blob } of kinds.values()) {
        const list = seen.filter((c) => c.type === type);
        fill(parts, false, list);
        fill(parts, true, list);
        if (!blob) continue;
        list.forEach((c, i) => blob.setMatrixAt(i, hitboxes.get(c)!.matrixWorld));
        blob.count = list.length;
        blob.visible = list.length > 0;
        blob.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      damageFx.dispose();
      for (const box of hitboxes.values()) hits.removeHitbox(box);
      for (const { parts, blob, hitGeo } of kinds.values()) {
        for (const { mesh } of parts) {
          mesh.removeFromParent();
          mesh.dispose();
        }
        if (blob) {
          blob.removeFromParent();
          disposeObject(blob);
          blob.dispose();
        }
        hitGeo.empty.dispose();
        hitGeo.loaded.dispose();
      }
      models.forEach(disposeObject);
      for (const m of skins) {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      }
      hitMat.dispose();
    },
  };
}
