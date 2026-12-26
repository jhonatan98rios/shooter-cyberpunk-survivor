import type { Car } from "../cars/car";
import { angleDiff } from "../core/math";
import type { Point } from "../enemies/nav";

// Standing on a car that moves: he keeps his place on it and turns with it. Pure.

const FAR = 3; // m in one frame: the car was put somewhere else, he does not go with it

export type Carried = Point & { turn: number }; // m, and rad he was turned
export const NOT_CARRIED: Carried = { x: 0, z: 0, turn: 0 };

// Call it before the car moves, and what it returns after: how far that took him.
export function surf(car: Car, at: Point): () => Carried {
  const from = { x: at.x, z: at.z };
  const place = car.toLocal(from);
  const { yaw } = car;
  return () => {
    const to = car.toWorld(place);
    const by = { x: to.x - from.x, z: to.z - from.z, turn: angleDiff(yaw, car.yaw) };
    return Math.hypot(by.x, by.z) < FAR ? by : NOT_CARRIED;
  };
}
