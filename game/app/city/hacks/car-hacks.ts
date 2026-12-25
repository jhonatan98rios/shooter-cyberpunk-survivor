import type { Car, Pedals } from "../cars/car";
import type { Drivers } from "../cars/motion";
import { CIRCLING, type CarHack } from "../config/hacks";

// The cars that drive in circles by themselves because the player hacked them. Pure, so it is unit tested.

export type CarHacks = {
  start: (car: Car, hack: CarHack) => void;
  update: (dt: number) => Car[]; // call it once per frame before the cars move. Returns the ones that blink now: they will explode
  drivers: () => Drivers; // what the hack does with each
  has: (car: Car) => boolean;
  stop: (car: Car) => void;
  clear: () => void;
};

// Anticlockwise from above is to its left. The wheels are at full lock at any speed: with the steering of a driver it
// would only make half a turn.
export const circle = (car: Car): Pedals => ({ throttle: car.speed < CIRCLING.speed ? 1 : 0, steer: -1, handbrake: false, fullLock: true });

// How often it has blinked after `t` of `time` seconds: faster and faster.
const blinks = (t: number, time: number) => {
  const [from, to] = CIRCLING.blinks;
  return Math.floor(from * t + ((to - from) * t * t) / (2 * time));
};

export function createCarHacks(): CarHacks {
  const hacked = new Map<Car, { hack: CarHack; t: number }>(); // t: s it has circled
  return {
    start(car, hack) {
      hacked.set(car, { hack, t: 0 });
    },
    update(dt) {
      const blinking: Car[] = [];
      for (const [car, h] of hacked) {
        const { time, explodes } = h.hack;
        if (!car.broken && h.t < time - 1e-9) {
          if (explodes && blinks(h.t + dt, time) > blinks(h.t, time)) blinking.push(car);
          h.t += dt;
          continue;
        }
        hacked.delete(car);
        if (explodes) car.takeDamage(car.hp); // the fleet blows up every car that breaks, once
      }
      return blinking;
    },
    drivers: () => new Map([...hacked.keys()].map((car) => [car, circle(car)])),
    has: (car) => hacked.has(car),
    stop(car) {
      hacked.delete(car);
    },
    clear: () => hacked.clear(),
  };
}
