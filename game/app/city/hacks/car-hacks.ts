import type { Car, Pedals } from "../cars/car";
import type { Drivers } from "../cars/motion";
import { CIRCLING, type CarHack } from "../config/hacks";

// The cars that drive in circles by themselves because the player hacked them. Pure, so it is unit tested.

export type CarHacks = {
  start: (car: Car, hack: CarHack) => void;
  update: (dt: number) => Car[]; // call it once per frame before the cars move. Returns the ones that are free again
  drivers: () => Drivers; // what the hack does with each
  has: (car: Car) => boolean;
  stop: (car: Car) => void;
  clear: () => void;
};

// Anticlockwise from above is to its left. The wheels are at full lock at any speed: with the steering of a driver it
// would only make half a turn.
export const circle = (car: Car): Pedals => ({ throttle: car.speed < CIRCLING.speed ? 1 : 0, steer: -1, handbrake: false, fullLock: true });

export function createCarHacks(): CarHacks {
  const left = new Map<Car, number>(); // s
  return {
    start(car, { time }) {
      left.set(car, time);
    },
    update(dt) {
      const over: Car[] = [];
      for (const [car, t] of left) {
        if (!car.broken && t > 1e-9) {
          left.set(car, t - dt);
          continue;
        }
        left.delete(car);
        if (!car.broken) over.push(car);
      }
      return over;
    },
    drivers: () => new Map([...left.keys()].map((car) => [car, circle(car)])),
    has: (car) => left.has(car),
    stop(car) {
      left.delete(car);
    },
    clear: () => left.clear(),
  };
}
