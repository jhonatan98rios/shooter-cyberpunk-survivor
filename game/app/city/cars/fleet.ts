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
import { Car, type Pedals } from "./car";
import { parkingSpots } from "./parking";

// Every car in the city: loads the model, parks them, moves the ones that roll and draws them.
// Each part of the model is one InstancedMesh for all the cars, so the draw calls do not depend on how many
// there are; every frame the cars in view are written into it. Broken cars use a second set with a burnt material.

export type Fleet = {
  load: (loader: GLTFLoader) => Promise<void>;
  cars: readonly Car[]; // empty until loaded
  reset: () => void; // every car back in its place, as new
  update: (dt: number, driven: Car | null, pedals: Pedals | null) => void;
  nearest: (p: { x: number; z: number }) => Car | null; // the car the player could get into from here
  pushOut: (p: { x: number; z: number }, radius: number, slide?: number) => boolean; // keeps a person out of the cars (see Car.pushOut)
  draw: (camera: THREE.Camera) => void; // once per frame, before rendering
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  hits: HitWorld; // bullets hit the cars: one hitbox each
  rects: Rect[]; // what cars crash into
  poles: Rect[]; // and lamp posts, which people walk past
  simpleMaterials: boolean;
  liveShadows: boolean; // cars cast real shadows; without, each has a dark spot under it
  onHit: (car: Car) => void; // the player shot one
  onExplode: (car: Car, at: THREE.Vector3) => void; // one ran out of health, whoever did it. at: its middle, valid during the call
};

// offset: null for the body, else where the wheel's centre is
type Part = { mesh: THREE.InstancedMesh; broken: boolean; offset: THREE.Vector3 | null };

const RAISED = [...SIDEWALKS, ...MEDIANS];
const onKerb = (x: number, z: number) => RAISED.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
const VIEW_RADIUS = 6; // m around a car: with room for its shadow

export function createFleet({ world, hits, rects, poles, simpleMaterials, liveShadows, onHit, onExplode }: Opts): Fleet {
  const type = PANAMERA;
  const cars: Car[] = [];
  const heights = new Map<Car, number>(); // m, the ground under it, smoothed over the kerbs
  const parts: Part[] = [];
  const hitboxes = new Map<Car, THREE.Mesh>();
  const solids = [rects, poles];
  let model: THREE.Object3D | null = null;
  let blob: THREE.InstancedMesh | null = null;
  const hitGeo = mergeGeometries(type.hitbox.map((b) => new THREE.BoxGeometry(...b.size).translate(0, b.y, b.z)));
  const hitMat = new THREE.MeshBasicMaterial();

  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4();
  const wheel = new THREE.Matrix4();
  const sphere = new THREE.Sphere(new THREE.Vector3(), VIEW_RADIUS);
  const euler = new THREE.Euler(0, 0, 0, "YXZ");

  const middle = new THREE.Vector3();

  const place = (car: Car) => {
    const box = hitboxes.get(car)!;
    box.position.set(car.x, heights.get(car)!, car.z);
    box.rotation.y = car.yaw;
    box.updateMatrixWorld(); // not in the scene: nothing else does it
  };

  // The cars of one state ("broken" or not) that are in view go to the front of the buffers.
  const fill = (broken: boolean, seen: readonly Car[]) => {
    const list = seen.filter((c) => c.broken === broken);
    for (const { mesh, broken: b, offset } of parts) {
      if (b !== broken) continue;
      list.forEach((car, i) => {
        m.copy(hitboxes.get(car)!.matrixWorld);
        if (offset) {
          euler.set(car.spin, offset.z > 0 ? -car.steer : 0, 0);
          m.multiply(wheel.makeRotationFromEuler(euler).setPosition(offset));
        }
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
      const { scene } = await loader.loadAsync(type.model);
      if (simpleMaterials) simplifyMaterials(scene);
      model = scene;
      scene.updateMatrixWorld(true);
      const spots = parkingSpots(type);
      const burnt = new Map<THREE.Material, THREE.Material>();
      const burn = (src: THREE.Material) => {
        const c = burnt.get(src) ?? src.clone();
        burnt.set(src, c);
        if (c instanceof THREE.MeshStandardMaterial || c instanceof THREE.MeshLambertMaterial) {
          c.color.set(CARS.wreck.color);
          c.emissiveIntensity = 0; // lights out
        }
        return c;
      };
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const isWheel = /^Wheel/.test(o.parent?.name ?? "");
        const offset = isWheel ? new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) : null;
        o.geometry.applyMatrix4(o.matrixWorld);
        if (offset) o.geometry.translate(-offset.x, -offset.y, -offset.z); // it turns around its own centre
        for (const broken of [false, true]) {
          const mat = o.material as THREE.Material;
          const mesh = new THREE.InstancedMesh(o.geometry, broken ? burn(mat) : mat, spots.length);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false; // draw() does it, car by car
          mesh.castShadow = liveShadows && !mat.transparent;
          mesh.receiveShadow = true;
          parts.push({ mesh, broken, offset });
          world.add(mesh);
        }
      });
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
      for (const car of cars) {
        car.reset();
        heights.set(car, 0);
        place(car);
      }
    },
    update(dt, driven, pedals) {
      dt = Math.min(dt, 0.05);
      for (const car of cars) {
        if (car !== driven && !car.moving) continue;
        car.update(dt, car === driven ? pedals : null, solids.flat(), cars);
        const y = heights.get(car)!;
        heights.set(car, y + ((onKerb(car.x, car.z) ? KERB_H : 0) - y) * (1 - Math.exp(-14 * dt)));
        place(car);
      }
      // a car broken by one of these explosions blows up in the next frame
      for (const car of cars.filter((c) => c.explode())) onExplode(car, middle.set(car.x, heights.get(car)! + CARS.explosion.height, car.z));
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
      for (const box of hitboxes.values()) hits.removeHitbox(box);
      for (const { mesh, broken } of parts) {
        mesh.removeFromParent();
        mesh.dispose();
        if (broken) (mesh.material as THREE.Material).dispose();
      }
      if (blob) {
        blob.removeFromParent();
        disposeObject(blob);
        blob.dispose();
      }
      if (model) disposeObject(model);
      hitGeo.dispose();
      hitMat.dispose();
    },
  };
}
