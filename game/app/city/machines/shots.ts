import * as THREE from "three";
import { noiseSource, playSound } from "../core/audio";
import { roofUnder, type Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { rand } from "../core/math";
import type { Target } from "../core/target";
import type { WarmItem } from "../core/three-utils";
import type { Cover } from "../cover/probe";
import { hasLineOfSight } from "../enemies/nav";
import { createTracers } from "../fx/tracers";

// The bullets of the machines: whether one lands, where it ends, its tracer and its sound.

export type Bullet = {
  damage: number;
  hitChance: { base: number; perMetre: number; min: number }; // of a player who stands
  miss: number; // m around him
  heavy?: boolean; // a deeper sound
};

export type Shots = {
  clear: (from: THREE.Vector3) => boolean; // does nothing stand between there and him?
  fire: (from: THREE.Vector3, bullet: Bullet, boost: number) => void;
  update: (dt: number) => void;
  prewarm: () => WarmItem;
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  hits: HitWorld;
  rects: Rect[];
  cover: Cover; // cars stop them
  onCover: (at: THREE.Vector3, normal: THREE.Vector3) => void;
  target: Target;
};
type Style = { width: number; color: readonly [number, number, number]; speed: number; length: number };

export function createShots({ world, hits, rects, cover, onCover, target }: Opts, style: Style): Shots {
  const tracers = createTracers(world, { ...style, color: new THREE.Color(...style.color) });
  const ray = new THREE.Raycaster();
  const chest = new THREE.Vector3();
  const dir = new THREE.Vector3();

  function sound(dist: number, heavy: boolean) {
    const time = heavy ? 0.16 : 0.1;
    playSound(Math.min(0.32, (heavy ? 8 : 3.5) / (dist + 8)), time, (a, out, t) => {
      const src = noiseSource(a, time, time / 4);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = Math.max(600, (heavy ? 1900 : 3000) - dist * 22);
      src.connect(lp).connect(out);
      src.start(t);
    });
  }

  return {
    clear(from) {
      target.chest(chest);
      if (!hasLineOfSight(from, chest, rects)) return false;
      dir.copy(chest).sub(from);
      ray.far = dir.length() - 0.3;
      ray.set(from, dir.normalize());
      return ray.intersectObjects(hits.solid, true).length === 0;
    },
    fire(from, { damage, hitChance: H, miss, heavy = false }, boost) {
      target.chest(chest);
      const dist = from.distanceTo(chest);
      let landed = Math.random() < Math.max(H.min, H.base - H.perMetre * dist) * target.hitShare;
      if (!landed) {
        chest.x += rand(-miss, miss);
        chest.z += rand(-miss, miss);
        chest.y = roofUnder(target.position, 0.4, rects, target.position.y);
      }
      const car = cover(from, chest);
      if (car) {
        landed = false;
        dir.copy(from).sub(chest).normalize();
        onCover(chest.set(car.point.x, car.point.y, car.point.z), dir);
      }
      tracers.add(from, chest);
      sound(dist, heavy);
      if (landed) target.takeDamage(damage * boost);
    },
    update: tracers.update,
    prewarm: tracers.prewarm,
    dispose: tracers.dispose,
  };
}
