import type { Rect } from "../core/collision";
import type { Car, Pedals } from "./car";
import { crash } from "./crash";

// Moves the cars of the city together, in short steps: first all of them drive, then they hit each other, and
// walls come last: nothing pushes a car into one.
// Pure: fleet.ts calls it once per frame.

const STEP = 1 / 60; // s: at full speed about half a metre, so a car never jumps through a fence

// driven: the car somebody is at the wheel of, with his pedals. Returns the cars that moved.
export function moveCars(dt: number, cars: readonly Car[], rects: Rect[], driven: Car | null = null, pedals: Pedals | null = null): Set<Car> {
  const moved = new Set<Car>();
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  for (let i = 0; i < n; i++) {
    const active = new Set(cars.filter((c) => c === driven || c.moving));
    for (const car of active) car.drive(dt / n, car === driven ? pedals : null);
    const touched = new Set(active); // with the ones they hit, which move from now on
    const done = new Set<Car>(); // each pair once
    for (const car of active) {
      done.add(car);
      for (const other of cars) if (!done.has(other) && crash(car, other) !== null) touched.add(other);
    }
    for (const car of touched) {
      car.hitWalls(dt / n, rects);
      moved.add(car);
    }
  }
  return moved;
}
