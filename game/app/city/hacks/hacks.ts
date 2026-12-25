import * as THREE from "three";
import type { Drone, Drones } from "../air/drones";
import type { Car } from "../cars/car";
import type { Fleet } from "../cars/fleet";
import type { Drivers } from "../cars/motion";
import { CAR_HACKS, DRONE_HACKS, HACK, type CarHackId, type DroneHackId } from "../config/hacks";
import type { HitWorld } from "../core/hits";
import type { WarmItem } from "../core/three-utils";
import type { Cover } from "../cover/probe";
import { closestToAim } from "./aim";
import { createCarHacks } from "./car-hacks";
import { createHackFx, type Mark } from "./fx";
import { createRam } from "./ram";
import { playHack } from "./sounds";

// The hacks of the player: what is under his crosshair, the RAM they load in, and what they do. He only has the ones
// he bought in the shop. Numbers: config/hacks.ts.

// ready: there is RAM for it right now
export type HackPrompt = { name: string; ram: number; ready: boolean };
export type HackHud = { ram: number; loads: { name: string; ram: number; share: number; left: number }[]; prompt: HackPrompt | null };

type Aim = { kind: "car"; target: Car } | { kind: "drone"; target: Drone };
type Job = Aim & { ram: number };

const NAMES = { car: "Car", drone: "Drone" };

// The version of each hack he has along, null without one. speed: RAM loaded per second.
export type Loadout = { car: CarHackId | null; drone: DroneHackId | null; ram: number; speed: number };

export type Hacks = {
  begin: (loadout: Loadout) => void; // a new run, with what he has bought
  press: () => void; // the key: hacks what is under the crosshair
  update: (dt: number) => void; // once per frame, before the cars move
  drivers: () => Drivers; // the cars that a hack drives
  drives: (car: Car) => boolean;
  letGo: (car: Car) => void; // the player got into it himself
  hud: () => HackHud | null; // null when he has no hack
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  camera: THREE.Camera;
  hits: HitWorld; // buildings and the ground are in the way
  fleet: Fleet;
  drones: Drones;
  cover: Cover; // finds the car on a line
  onFoot: () => boolean; // alive and not in a car: he can hack
  driven: () => Car | null;
};

export function createHacks({ world, camera, hits, fleet, drones, cover, onFoot, driven }: Opts): Hacks {
  const ram = createRam<Job>();
  const circling = createCarHacks();
  const fx = createHackFx(world);
  let picked: Pick<Loadout, "car" | "drone"> = { car: null, drone: null };
  let aimed: Aim | null = null; // under the crosshair, and it can be hacked
  let lookT = 0;

  const ray = new THREE.Raycaster();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const middle = new THREE.Vector3();

  const any = () => !!(picked.car || picked.drone);
  const cost = ({ kind }: Aim) => (kind === "car" ? CAR_HACKS[picked.car!].ram : DRONE_HACKS[picked.drone!].ram);
  const whole = (car: Car) => !car.broken && car !== driven() && fleet.cars.includes(car);
  const valid = (a: Aim) => (a.kind === "car" ? whole(a.target) : a.target.pilot.state === "flying" && drones.flying().includes(a.target));

  // Is there no building on the way? The rest of the ray is set.
  const clearTo = (distance: number) => {
    ray.set(from, dir);
    ray.far = distance;
    return ray.intersectObjects(hits.solid, true).length === 0;
  };

  // What is under the crosshair and can be hacked. People do not block it: in a horde it would never work.
  function look(): Aim | null {
    if (!any() || !onFoot()) return null;
    camera.getWorldPosition(from);
    camera.getWorldDirection(dir);
    return lookForDrone() ?? lookForCar();
  }

  function lookForDrone(): Aim | null {
    if (!picked.drone) return null;
    const drone = closestToAim(from, dir, drones.flying().filter((d) => !ram.has(d)), (d) => d.pilot, HACK.range, HACK.droneAngle);
    if (!drone) return null;
    const ahead = dir.clone();
    dir.set(drone.pilot.x, drone.pilot.y, drone.pilot.z).sub(from);
    const distance = dir.length();
    dir.normalize();
    const clear = clearTo(distance);
    dir.copy(ahead);
    return clear ? { kind: "drone", target: drone } : null;
  }

  function lookForCar(): Aim | null {
    if (!picked.car) return null;
    const hit = cover(from, to.copy(from).addScaledVector(dir, HACK.range));
    if (!hit || !whole(hit.car) || circling.has(hit.car) || ram.has(hit.car)) return null;
    return clearTo(hit.distance) ? { kind: "car", target: hit.car } : null;
  }

  const atCar = (car: Car) => middle.set(car.x, fleet.ground(car) + 0.8, car.z);
  const mark = (job: Job, share: number): Mark => {
    if (job.kind === "car") return { at: atCar(job.target).clone(), size: job.target.type.half.z, share };
    const { x, y, z } = job.target.pilot;
    return { at: new THREE.Vector3(x, y, z), size: 1.1, share };
  };

  function takeEffect(job: Job) {
    if (job.kind === "car") circling.start(job.target, CAR_HACKS[picked.car!]);
    else drones.hack(job.target, DRONE_HACKS[picked.drone!]);
  }

  function clear() {
    ram.reset(ram.total(), ram.speed());
    circling.clear();
    fx.clear();
    aimed = null;
  }

  return {
    begin(loadout) {
      clear();
      picked = { car: loadout.car, drone: loadout.drone };
      ram.reset(loadout.ram, loadout.speed);
    },
    press() {
      aimed = look();
      if (!aimed) return;
      const started = ram.start({ ...aimed, ram: cost(aimed) });
      playHack(started ? "load" : "refused");
      if (started) aimed = null;
    },
    update(dt) {
      if (dt <= 0) return;
      const blinking = circling.update(dt);
      for (const car of blinking) fx.blink(atCar(car));
      if (blinking.length) playHack("blink");
      const { done, lost } = ram.update(dt, valid);
      done.forEach(takeEffect);
      if (done.length) playHack("done");
      if (lost.length) playHack("lost");
      if ((lookT -= dt) <= 0) {
        lookT = HACK.lookEvery;
        aimed = look();
      }
      for (const car of circling.drivers().keys()) fx.glitch(atCar(car), car.type.half.z, dt);
      fx.marks(ram.loads().map(({ job, share }) => mark(job, share)), camera);
      fx.update(dt);
    },
    drivers: circling.drivers,
    drives: circling.has,
    letGo: circling.stop,
    hud: () =>
      any()
        ? {
            ram: ram.total(),
            loads: ram.loads().map(({ job, share, left }) => ({ name: NAMES[job.kind], ram: job.ram, share, left })),
            prompt: aimed && onFoot() ? { name: NAMES[aimed.kind], ram: cost(aimed), ready: ram.free() >= cost(aimed) } : null,
          }
        : null,
    clear,
    prewarm: fx.prewarm,
    dispose: fx.dispose,
  };
}
