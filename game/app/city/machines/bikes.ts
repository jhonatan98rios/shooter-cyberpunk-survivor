import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { lyingShare } from "../cars/bike";
import type { Car } from "../cars/car";
import { BIKE, LOOSE_BIKES as L } from "../config/bikes";
import { DUST } from "../config/dust";
import { URUBU as U } from "../config/machines";
import { disposeObject } from "../core/three-utils";
import { createHeadlight } from "./headlight";
import { darkSpot, engineNote, layMotorcycle, loadMachine, type MachineOpts } from "./parts";

// The motorcycles without an Urubu: they lie where he was shot until the player takes one. Each is a vehicle of the
// fleet, which moves it and takes its damage; here it is drawn, with the player on the one he rides. Numbers: config/bikes.ts.

export type Bikes = {
  load: (loader: GLTFLoader) => Promise<void>;
  setModel: (urubu: THREE.Object3D) => void; // an Urubu on his motorcycle: only the motorcycle is taken
  drop: (at: Dropped) => void;
  update: (dt: number) => void;
  clear: () => void; // the fleet takes its vehicles back itself
  prewarm: () => THREE.Object3D[];
  dispose: () => void;
};

// Where it was and how it moved when he fell off.
export type Dropped = { x: number; y: number; z: number; yaw: number; lean: number; velocity: { x: number; z: number } };

type View = { root: THREE.Group; lights: THREE.Object3D };
type Loose = { car: Car; view: View };

export function createBikes(opts: MachineOpts): Bikes {
  const { world, target } = opts;
  let model: THREE.Object3D | null = null;
  let paint: THREE.Material | null = null;
  let rider: THREE.Group | null = null;
  const coats: THREE.Mesh[] = []; // the meshes of the rider, with the shapes `wind` and `lean`
  const loose: Loose[] = []; // the oldest first
  const idle: View[] = [];
  const headlight = createHeadlight();
  const spot = opts.liveShadows ? null : darkSpot(1.5, 3);
  const look = new THREE.Vector3();
  let time = 0;
  let engineT = 0;

  function makeView(): View {
    const root = new THREE.Group();
    root.rotation.order = "YXZ";
    const copy = model!.clone(true);
    copy.position.z += U.middle;
    const lights = headlight.clone(true);
    root.add(copy, lights);
    if (spot) root.add(spot.clone());
    root.traverse((o) => (o.raycast = () => {})); // the fleet has its hitbox
    return { root, lights };
  }

  function remove(one: Loose) {
    opts.fleet().remove(one.car);
    hide(one);
  }

  function hide(one: Loose) {
    one.view.root.removeFromParent();
    idle.push(one.view);
    loose.splice(loose.indexOf(one), 1);
  }

  // Room for one more: the oldest he does not see goes, or else the oldest.
  function makeRoom() {
    if (loose.length < L.most) return;
    target.facing(look);
    const free = loose.filter(({ car }) => car !== opts.driven());
    const unseen = free.find(({ car }) => {
      const [dx, dz] = [car.x - target.position.x, car.z - target.position.z];
      return Math.hypot(dx, dz) > L.hidden || dx * look.x + dz * look.z < 0;
    });
    const gone = unseen ?? free[0];
    if (gone) remove(gone);
  }

  // He holds on, his coat flies and he leans with it.
  function sit(car: Car) {
    const fast = Math.min(1, Math.abs(car.speed) / L.coat.full);
    const beat = Math.sin(time * L.coat.rate) * 0.6 + Math.sin(time * L.coat.rate * 1.7) * 0.4;
    for (const { morphTargetDictionary: names, morphTargetInfluences: shares } of coats) {
      if (!names || !shares) continue;
      shares[names.wind] = Math.max(0, Math.min(1, fast * (1 - L.coat.flutter * (1 - beat))));
      shares[names.lean] = Math.max(-1, Math.min(1, car.lean / U.lean));
    }
  }

  return {
    async load(loader) {
      rider = await loadMachine(loader, L.rider, opts);
      rider.position.z += U.middle;
      rider.traverse((o) => {
        o.raycast = () => {};
        if (o instanceof THREE.Mesh) coats.push(o);
      });
    },
    setModel(urubu) {
      model = urubu.clone(true);
      const others: THREE.Object3D[] = [];
      model.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if ((o.material as THREE.Material).name !== U.bike) return others.push(o);
        o.material = paint ??= (o.material as THREE.Material).clone(); // the same look, but it does not shine with the enemies
      });
      others.forEach((o) => o.removeFromParent());
    },
    drop({ x, y, z, yaw, lean, velocity }) {
      if (!model) return;
      makeRoom();
      const car = opts.fleet().spawn(BIKE, { x, z, yaw }, y);
      if (!car) return;
      car.lying = true;
      car.lean = lean || (Math.random() - 0.5) * 0.01;
      car.vx = velocity.x;
      car.vz = velocity.z;
      car.yawRate = Math.sign(car.lean) * L.skid;
      const view = idle.pop() ?? makeView();
      world.add(view.root);
      loose.push({ car, view });
      layMotorcycle(view.root, { ...car, y, lying: lyingShare(car.lean) }, 1);
    },
    update(dt) {
      time += dt;
      const fleet = opts.fleet();
      const ridden = opts.driven();
      for (const one of [...loose]) {
        const { car, view } = one;
        if (car.broken && car !== ridden) { // it has blown up, and nothing is left of it
          remove(one);
          continue;
        }
        view.root.visible = !car.broken;
        layMotorcycle(view.root, { x: car.x, z: car.z, y: fleet.ground(car), yaw: car.yaw, lean: car.lean, lying: lyingShare(car.lean), airborne: car.airborne }, Math.min(1, 9 * dt));
        view.lights.visible = car === ridden;
        if (car.moving && !car.airborne) opts.dust?.trail(car, car.toWorld({ x: 0, z: -U.axles / 2 }), DUST.bike);
        if (car !== ridden || !rider) continue;
        if (rider.parent !== view.root) view.root.add(rider);
        sit(car);
      }
      if (!loose.some(({ car }) => car === ridden)) return void rider?.removeFromParent();
      if ((engineT -= dt) > 0 || !ridden || ridden.broken) return;
      engineT = U.engine.every;
      engineNote(48 + Math.abs(ridden.speed) * 4.2, U.engine.gain, 900);
    },
    clear() {
      rider?.removeFromParent();
      for (const one of [...loose]) hide(one);
    },
    prewarm() {
      if (!model) return [];
      const view = makeView();
      if (rider) view.root.add(rider);
      idle.push(view);
      return [view.root];
    },
    dispose() {
      for (const one of [...loose]) hide(one);
      if (rider) disposeObject(rider);
      disposeObject(headlight);
      if (spot) disposeObject(spot);
      paint?.dispose(); // its textures are those of the Urubus
    },
  };
}
