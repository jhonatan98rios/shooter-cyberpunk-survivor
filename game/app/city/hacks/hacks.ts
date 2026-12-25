import * as THREE from "three";
import type { Car } from "../cars/car";
import type { Fleet } from "../cars/fleet";
import type { Drivers } from "../cars/motion";
import type { ItemId } from "../config/economy";
import { CAR_HACK, HACK } from "../config/hacks";
import type { HitWorld } from "../core/hits";
import type { WarmItem } from "../core/three-utils";
import type { Cover } from "../cover/probe";
import { createCarHacks } from "./car-hacks";
import { createHackFx, type Mark } from "./fx";
import { createRam } from "./ram";
import { playHack } from "./sounds";

// The hacks of the player: what is under his crosshair, the RAM they load in, and what they do. He only has the ones
// he bought in the shop. Numbers: config/hacks.ts.

// ready: there is RAM for it right now
export type HackPrompt = { name: string; ram: number; ready: boolean };
export type HackHud = { ram: number; loads: { name: string; ram: number; share: number; left: number }[]; prompt: HackPrompt | null };

type Job = { target: Car; ram: number; name: string };

export type Hacks = {
  begin: (owned: readonly ItemId[]) => void; // a new run, with what he has bought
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
  cover: Cover; // finds the car on a line
  onFoot: () => boolean; // alive and not in a car: he can hack
  driven: () => Car | null;
};

export function createHacks({ world, camera, hits, fleet, cover, onFoot, driven }: Opts): Hacks {
  const ram = createRam<Job>();
  const circling = createCarHacks();
  const fx = createHackFx(world);
  let owned: readonly ItemId[] = [];
  let aimed: Car | null = null; // under the crosshair, and it can be hacked
  let lookT = 0;

  const ray = new THREE.Raycaster();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const middle = new THREE.Vector3();

  const whole = (car: Car) => !car.broken && car !== driven() && fleet.cars.includes(car);

  // People do not block it: in a horde it would never work.
  function look(): Car | null {
    if (!owned.includes("carHack") || !onFoot()) return null;
    camera.getWorldPosition(from);
    camera.getWorldDirection(dir);
    const hit = cover(from, to.copy(from).addScaledVector(dir, HACK.range));
    if (!hit || !whole(hit.car) || circling.has(hit.car) || ram.has(hit.car)) return null;
    ray.set(from, dir);
    ray.far = hit.distance;
    return ray.intersectObjects(hits.solid, true).length ? null : hit.car;
  }

  const at = (car: Car) => middle.set(car.x, fleet.ground(car) + 0.8, car.z);
  const size = (car: Car) => car.type.half.z;

  function clear() {
    ram.reset();
    circling.clear();
    fx.clear();
    aimed = null;
  }

  return {
    begin(items) {
      clear();
      owned = items;
    },
    press() {
      aimed = look();
      if (!aimed) return;
      const started = ram.start({ target: aimed, ram: CAR_HACK.ram, name: "Car" });
      playHack(started ? "load" : "refused");
      if (started) aimed = null;
    },
    update(dt) {
      if (dt <= 0) return;
      circling.update(dt);
      const { done, lost } = ram.update(dt, (job) => whole(job.target));
      for (const { target } of done) circling.start(target, CAR_HACK);
      if (done.length) playHack("done");
      if (lost.length) playHack("lost");
      if ((lookT -= dt) <= 0) {
        lookT = HACK.lookEvery;
        aimed = look();
      }
      for (const car of circling.drivers().keys()) fx.glitch(at(car), size(car), dt);
      fx.marks(ram.loads().map(({ job, share }): Mark => ({ at: at(job.target).clone(), size: size(job.target), share })), camera);
      fx.update(dt);
    },
    drivers: circling.drivers,
    drives: circling.has,
    letGo: circling.stop,
    hud: () =>
      owned.includes("carHack")
        ? {
            ram: ram.total(),
            loads: ram.loads().map(({ job, share, left }) => ({ name: job.name, ram: job.ram, share, left })),
            prompt: aimed && onFoot() ? { name: "Car", ram: CAR_HACK.ram, ready: ram.free() >= CAR_HACK.ram } : null,
          }
        : null,
    clear,
    prewarm: fx.prewarm,
    dispose: fx.dispose,
  };
}
