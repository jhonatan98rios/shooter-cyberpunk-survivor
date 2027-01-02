import type { Rect } from "../core/collision";
import type { Car, Pedals } from "./car";
import { crash, crashDamage } from "./crash";

// Moves the cars of the city together, in short steps: first all of them drive, then they hit each other, and
// walls come last: nothing pushes a car into one.
// Pure: fleet.ts calls it once per frame.

const STEP = 1 / 60; // s: at full speed about half a metre, so a car never jumps through a fence

export type Drivers = ReadonlyMap<Car, Pedals>; // the cars with somebody at the wheel, and what he does

// Returns the cars that moved.
// onCrash: a car hit another one or a wall at `speed` (m/s), fast enough to be damaged; it has already lost the health. wall: not another car.
export function moveCars(dt: number, cars: readonly Car[], rects: Rect[], drivers: Drivers = new Map(), onCrash?: (car: Car, speed: number, wall: boolean) => void): Set<Car> {
  const damage = (car: Car, speed: number, wall = false) => {
    const lost = crashDamage(speed) * (car.type.bike?.crashShare ?? 1);
    if (lost === 0) return;
    car.takeDamage(lost);
    onCrash?.(car, speed, wall);
  };
  const moved = new Set<Car>();
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  for (let i = 0; i < n; i++) {
    const active = new Set(cars.filter((c) => drivers.has(c) || c.moving));
    for (const car of active) car.drive(dt / n, drivers.get(car) ?? null);
    const touched = new Set(active); // with the ones they hit, which move from now on
    const done = new Set<Car>(); // each pair once
    for (const car of active) {
      if (car.lying) continue;
      done.add(car);
      for (const other of cars) {
        const speed = done.has(other) || other.lying ? null : crash(car, other);
        if (speed === null) continue;
        touched.add(other);
        damage(car, speed);
        damage(other, speed);
      }
    }
    for (const car of touched) {
      damage(car, car.hitWalls(dt / n, rects), true);
      moved.add(car);
    }
  }
  return moved;
}
