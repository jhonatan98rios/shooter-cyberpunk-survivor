import * as THREE from "three";
import { CARS } from "../config/cars";
import { createPuffs } from "../fx/puffs";
import type { Car } from "./car";

// What comes out of the engine: smoke from a damaged car, thicker and darker the worse it is, flames when it is
// about to blow up, and the smoke of a wreck.

export type DamageFx = {
  update: (dt: number, cars: readonly Car[], heightOf: (car: Car) => number, viewer: { x: number; z: number }) => void;
  clear: () => void;
  dispose: () => void;
};

// How bad it is: 0 at the health where the smoke starts (or more), 1 with none left.
export const smokeLevel = (health: number) => Math.max(0, 1 - health / CARS.smoke.from);
export const onFire = (health: number) => health > 0 && health <= CARS.smoke.fireFrom;

export function createDamageFx(world: THREE.Object3D): DamageFx {
  const S = CARS.smoke;
  const smoke = createPuffs(world, { count: S.count, opacity: S.opacity });
  const flames = createPuffs(world, { count: S.flameCount, opacity: 0.9, glow: true });
  let due = new WeakMap<Car, { smoke: number; flame: number }>(); // puffs owed, with the fraction
  const at = new THREE.Vector3();
  const color = new THREE.Color();
  const [light, dark] = [new THREE.Color(S.light), new THREE.Color(S.dark)];
  const flameColor = new THREE.Color(...S.flameColor);

  return {
    update(dt, cars, heightOf, viewer) {
      for (const car of cars) {
        const health = car.hp / car.type.health;
        const level = smokeLevel(health);
        if (level === 0 || Math.hypot(car.x - viewer.x, car.z - viewer.z) > S.distance) continue;
        const owed = due.get(car) ?? { smoke: 0, flame: 0 };
        due.set(car, owed);
        const { engine } = car.type;
        const spot = (spread: number) => {
          const p = car.toWorld({ x: (Math.random() - 0.5) * spread, z: engine.z + (Math.random() - 0.5) * spread });
          return at.set(p.x, heightOf(car) + engine.y, p.z);
        };
        owed.smoke += dt * (car.broken ? S.wreckRate : THREE.MathUtils.lerp(S.rate[0], S.rate[1], level));
        for (; owed.smoke >= 1; owed.smoke--) smoke.add(spot(0.7), car.broken ? S.wreckPuff : S.puff, color.lerpColors(light, dark, level).multiplyScalar(0.8 + Math.random() * 0.4));
        if (!onFire(health)) continue;
        owed.flame += dt * S.flameRate;
        for (; owed.flame >= 1; owed.flame--) flames.add(spot(0.8), S.flame, flameColor);
      }
      smoke.update(dt);
      flames.update(dt);
    },
    clear() {
      due = new WeakMap();
      smoke.clear();
      flames.clear();
    },
    dispose() {
      smoke.dispose();
      flames.dispose();
    },
  };
}
