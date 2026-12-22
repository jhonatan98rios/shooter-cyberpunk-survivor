import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CARS, PANAMERA } from "../config/cars";
import type { Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { simplifyMaterials } from "../core/simple-materials";
import { radialTexture } from "../core/textures";
import { disposeObject } from "../core/three-utils";
import { KERB_H, MEDIANS, SIDEWALKS } from "../plan";
import { Car, runOverDamage, type Pedals } from "./car";
import { createDamageFx } from "./damage-fx";
import { moveCars } from "./motion";
import { parkingSpots } from "./parking";

// Every car in the city: loads the model, parks them, moves the ones that roll and draws them.
// Each part of the model is one InstancedMesh for all the cars, so the draw calls do not depend on how many
// there are; every frame the cars in view are written into it. Broken cars use a second set, made from the wreck model.

export type Crash = { damage: number; push: { x: number; z: number } }; // push: m/s

export type Fleet = {
  load: (loader: GLTFLoader) => Promise<void>;
  cars: readonly Car[]; // empty until loaded
  reset: () => void; // every car back in its place, as new
  update: (dt: number, driven: Car | null, pedals: Pedals | null) => void;
  nearest: (p: { x: number; z: number }) => Car | null; // the car the player could get into from here
  pushOut: (p: { x: number; z: number }, radius: number, slide?: number) => boolean; // keeps a person out of the cars (see Car.pushOut)
  block: (p: { x: number; z: number }, radius: number) => void; // the same, but only out of the cars standing still
  runOver: (p: { x: number; z: number }, radius: number, dt: number) => Crash | null; // the hit a person here took from a car in the last dt seconds; null if none, or too slow to hurt
  draw: (camera: THREE.Camera) => void; // once per frame, before rendering
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  viewer: { x: number; z: number }; // live: only cars near it smoke
  hits: HitWorld; // bullets hit the cars: one hitbox each
  rects: Rect[]; // what cars crash into
  poles: Rect[]; // and lamp posts, which people walk past
  simpleMaterials: boolean;
  liveShadows: boolean; // cars cast real shadows; without, each has a dark spot under it
  onHit: (car: Car) => void; // the player shot one
  onCrash: (car: Car, speed: number) => void; // one ran into another or into a wall, or was hit, at this speed (m/s)
  onExplode: (car: Car, at: THREE.Vector3) => void; // one ran out of health, whoever did it. at: its middle, valid during the call
};

// offset: null for the body, else where the wheel's centre is. broken: part of the wreck. fire: its flames
type Part = { mesh: THREE.InstancedMesh; broken: boolean; offset: THREE.Vector3 | null; fire: boolean };

const RAISED = [...SIDEWALKS, ...MEDIANS];
const onKerb = (x: number, z: number) => RAISED.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
const VIEW_RADIUS = 6; // m around a car: with room for its shadow

export function createFleet({ world, viewer, hits, rects, poles, simpleMaterials, liveShadows, onHit, onCrash, onExplode }: Opts): Fleet {
  const type = PANAMERA;
  const cars: Car[] = [];
  const heights = new Map<Car, number>(); // m, the ground under it, smoothed over the kerbs
  const parts: Part[] = [];
  const hitboxes = new Map<Car, THREE.Mesh>();
  const solids = [rects, poles];
  const damageFx = createDamageFx(world);
  const models: THREE.Object3D[] = [];
  let time = 0; // s, moves the flames
  let blob: THREE.InstancedMesh | null = null;
  const hitGeo = mergeGeometries(type.hitbox.map((b) => new THREE.BoxGeometry(...b.size).translate(0, b.y, b.z)));
  const hitMat = new THREE.MeshBasicMaterial();

  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4();
  const wheel = new THREE.Matrix4();
  const flames = new THREE.Matrix4();
  const sphere = new THREE.Sphere(new THREE.Vector3(), VIEW_RADIUS);
  const euler = new THREE.Euler(0, 0, 0, "YXZ");

  const middle = new THREE.Vector3();

  const place = (car: Car) => {
    const box = hitboxes.get(car)!;
    box.position.set(car.x, heights.get(car)!, car.z);
    box.rotation.y = car.yaw;
    box.updateMatrixWorld(); // not in the scene: nothing else does it
  };

  // Flames of the nth car: they stretch and lean, each car at its own moment.
  const flicker = (n: number) => {
    const F = CARS.flames;
    const t = time + n * 1.7;
    const tall = 1 + F.stretch * (0.6 * Math.sin(t * 11) + 0.4 * Math.sin(t * 17.3));
    return flames.set(1, F.sway * Math.sin(t * 5.1), 0, 0, 0, tall, 0, 0, 0, F.sway * Math.sin(t * 6.7), 1, 0, 0, 0, 0, 1);
  };

  // The cars of one state ("broken" or not) that are in view go to the front of the buffers.
  const fill = (broken: boolean, seen: readonly Car[]) => {
    const list = seen.filter((c) => c.broken === broken);
    for (const { mesh, broken: b, offset, fire } of parts) {
      if (b !== broken) continue;
      list.forEach((car, i) => {
        m.copy(hitboxes.get(car)!.matrixWorld);
        if (offset) {
          euler.set(car.spin, offset.z > 0 ? -car.steer : 0, 0);
          m.multiply(wheel.makeRotationFromEuler(euler).setPosition(offset));
        }
        if (fire) m.multiply(flicker(cars.indexOf(car)));
        mesh.setMatrixAt(i, m);
      });
      mesh.count = list.length;
      mesh.visible = list.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    cars,
    async load(loader) {
      const [{ scene: whole }, { scene: wreck }] = await Promise.all([loader.loadAsync(type.model), loader.loadAsync(type.wreck)]);
      const spots = parkingSpots(type);
      const addPart = (o: THREE.Mesh, broken: boolean) => {
        const mat = o.material as THREE.Material;
        const fire = broken && o.name === "Fire";
        if (fire) (mat as THREE.MeshBasicMaterial).color.setScalar(CARS.flames.glow);
        const offset = /^Wheel/.test(o.parent?.name ?? "") ? new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) : null;
        o.geometry.applyMatrix4(o.matrixWorld);
        if (offset) o.geometry.translate(-offset.x, -offset.y, -offset.z); // it turns around its own centre
        const mesh = new THREE.InstancedMesh(o.geometry, mat, spots.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; // draw() does it, car by car
        mesh.castShadow = liveShadows && !fire && !mat.transparent;
        mesh.receiveShadow = !fire;
        parts.push({ mesh, broken, offset, fire });
        world.add(mesh);
      };
      for (const scene of [whole, wreck]) {
        if (simpleMaterials) simplifyMaterials(scene);
        models.push(scene);
        scene.updateMatrixWorld(true);
        scene.traverse((o) => {
          if (o instanceof THREE.Mesh) addPart(o, scene === wreck);
        });
      }
      if (!liveShadows) {
        const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: radialTexture(true), transparent: true, opacity: 0.8, depthWrite: false });
        blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(type.half.x * 3.6, type.half.z * 2.9).rotateX(-Math.PI / 2).translate(0, 0.04, 0), mat, spots.length);
        blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        blob.frustumCulled = false;
        world.add(blob);
      }
      for (const spot of spots) {
        const car = new Car(type, spot);
        const box = new THREE.Mesh(hitGeo, hitMat);
        cars.push(car);
        heights.set(car, 0);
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
      }
    },
    reset() {
      damageFx.clear();
      for (const car of cars) {
        car.reset();
        heights.set(car, 0);
        place(car);
      }
    },
    update(dt, driven, pedals) {
      dt = Math.min(dt, 0.05);
      time += dt;
      for (const car of moveCars(dt, cars, solids.flat(), driven, pedals, onCrash)) {
        const y = heights.get(car)!;
        heights.set(car, y + ((onKerb(car.x, car.z) ? KERB_H : 0) - y) * (1 - Math.exp(-14 * dt)));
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
        if (car.broken) continue;
        const d = car.distanceTo(p);
        if (d <= bestD) {
          bestD = d;
          best = car;
        }
      }
      return best;
    },
    pushOut(p, radius, slide) {
      let hit = false;
      for (const car of cars) hit = car.pushOut(p, radius, slide) || hit;
      return hit;
    },
    block(p, radius) {
      for (const car of cars) if (!car.moving) car.pushOut(p, radius);
    },
    runOver(p, radius, dt) {
      for (const car of cars) {
        const damage = runOverDamage(car.impact(p, radius, dt));
        if (damage > 0) return { damage, push: car.shove(p) };
      }
      return null;
    },
    draw(camera) {
      if (!cars.length) return;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(m.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse));
      const seen = cars.filter((c) => frustum.intersectsSphere(sphere.set(sphere.center.set(c.x, 0.7, c.z), VIEW_RADIUS)));
      fill(false, seen);
      fill(true, seen);
      if (!blob) return;
      seen.forEach((c, i) => blob!.setMatrixAt(i, hitboxes.get(c)!.matrixWorld));
      blob.count = seen.length;
      blob.visible = seen.length > 0;
      blob.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      damageFx.dispose();
      for (const box of hitboxes.values()) hits.removeHitbox(box);
      for (const { mesh } of parts) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      if (blob) {
        blob.removeFromParent();
        disposeObject(blob);
        blob.dispose();
      }
      models.forEach(disposeObject);
      hitGeo.dispose();
      hitMat.dispose();
    },
  };
}
