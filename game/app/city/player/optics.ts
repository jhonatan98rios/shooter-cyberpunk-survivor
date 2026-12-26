import * as THREE from "three";
import { EYES } from "../config/economy";
import { EYES_FX, PLAYER } from "../config/player";
import { playSound } from "../core/audio";
import type { HitWorld } from "../core/hits";
import type { Cover } from "../cover/probe";
import { byAim, createLock, viewTo } from "./lock";

// The falcon eyes: enemies shine while he aims, and aim pressed twice turns his view to the closest one. lock.ts has the turn.

// A place on an enemy to aim at. box: its hitbox, gone when he is dead. weak: more damage there.
// behind: other hitboxes of the same enemy, which may stop the bullet first.
export type Mark = { at: THREE.Object3D; box: THREE.Object3D; weak?: boolean; behind?: THREE.Object3D[] };
export type Prey = { marks: Mark[]; range: number }; // marks: the best first

export type Optics = {
  begin: (value: number) => void; // a new run. What the implant can do (EYES), 0 for none
  aim: (on: boolean) => void; // the aim button
  press: () => boolean; // it was pressed twice. False when he has nothing that uses it
  update: (dt: number, free: boolean) => number; // every frame, after he moves: rad his view turned sideways. free: alive and on foot
  stop: () => void;
  charge: () => number | null; // 0..1, 1 is ready; null: he has no turn
};

type Opts = {
  camera: THREE.Camera;
  hits: HitWorld;
  cover: Cover;
  prey: () => Prey[]; // everybody he could turn to
  show: (k: number) => void; // 0..1: how much enemies shine and the rest goes dark
};

export function createOptics({ camera, hits, cover, prey, show }: Opts): Optics {
  const lock = createLock();
  let value = 0;
  let held = false;
  let target: Mark | null = null;
  let shown = 0;
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const place = (m: Mark) => m.at.getWorldPosition(new THREE.Vector3());

  function clear(m: Mark): boolean {
    const to = place(m);
    if (cover(camera.position, to)) return false;
    dir.copy(to).sub(camera.position);
    ray.far = dir.length();
    ray.set(camera.position, dir.normalize());
    if (ray.intersectObjects(hits.solid, true).length) return false;
    return !m.behind || ray.intersectObjects([m.box, ...m.behind], false)[0]?.object === m.box;
  }

  function look(): Mark | null {
    const all = prey().map(({ marks, range }) => {
      const usable = marks.filter((m) => !m.weak || value >= EYES.weak);
      return { marks: usable, points: usable.map(place), range };
    });
    for (const { marks } of byAim(camera.position, camera.getWorldDirection(new THREE.Vector3()), all, PLAYER.eyes.angle)) {
      const seen = marks.find(clear);
      if (seen) return seen;
    }
    return null;
  }

  const stop = () => {
    lock.stop();
    target = null;
  };

  return {
    begin(has) {
      value = has;
      held = false;
      stop();
      lock.reset();
      show((shown = 0));
    },
    aim(on) {
      held = on;
    },
    press() {
      if (value < EYES.body) return false;
      if (lock.active()) return true;
      const found = lock.charge() === 1 ? look() : null;
      if (found && lock.start()) target = found;
      playLock(!!target);
      return true;
    },
    update(dt, free) {
      lock.update(dt);
      const goal = free && held && value >= EYES.highlight ? 1 : 0;
      if (shown !== goal) {
        shown += (goal - shown) * (1 - Math.exp(-EYES_FX.rate * dt));
        if (Math.abs(goal - shown) < 0.01) shown = goal;
        show(shown);
      }
      if (target && (!free || !hits.tagOf(target.box))) stop();
      if (!target) return 0;
      const { x: pitch, y: yaw } = camera.rotation.reorder("YXZ");
      const next = lock.turn(dt, { yaw, pitch }, viewTo(camera.position, place(target)));
      camera.rotation.set(next.pitch, next.yaw, 0, "YXZ");
      if (!lock.active()) target = null;
      return next.yaw - yaw;
    },
    stop,
    charge: () => (value >= EYES.body ? Math.floor(lock.charge() * 20) / 20 : null),
  };
}

// Two quick rising notes, or a low one when there is nobody or it is not ready.
function playLock(found: boolean) {
  playSound(found ? 0.1 : 0.08, 0.14, (a, out, t) => {
    const o = a.createOscillator();
    o.type = found ? "sine" : "square";
    o.frequency.setValueAtTime(found ? 1300 : 150, t);
    if (found) o.frequency.setValueAtTime(2000, t + 0.05);
    o.connect(out);
    o.start(t);
    o.stop(t + (found ? 0.12 : 0.05));
  });
}
