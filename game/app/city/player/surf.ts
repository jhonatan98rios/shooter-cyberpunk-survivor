import type { Car } from "../cars/car";
import type { Point } from "../enemies/nav";

// Standing on a car that moves: he keeps his place on it. Pure.

const FAR = 3; // m in one frame: the car was put somewhere else, he does not go with it

// Call it before the car moves, and what it returns after: how far that took him, m.
export function surf(car: Car, at: Point): () => Point {
  const from = { x: at.x, z: at.z };
  const place = car.toLocal(from);
  return () => {
    const to = car.toWorld(place);
    const by = { x: to.x - from.x, z: to.z - from.z };
    return Math.hypot(by.x, by.z) < FAR ? by : { x: 0, z: 0 };
  };
}
