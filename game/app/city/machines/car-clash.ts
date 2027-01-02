import type { Car } from "../cars/car";
import { URUBU as U } from "../config/machines";
import type { Point } from "../enemies/nav";

// An Urubu and the car or motorcycle the player drives touch: who ran into whom? Only the speed of the player's own vehicle
// towards him counts against him. Whatever else brings them together is his attack, and he stays on his wheels. Pure.

export type Clash = {
  kind: "attack" | "knock" | "kill";
  speed: number; // m/s they came together at
  out: Point; // away from the bodywork, where they touch
};

// steady: he only rides next to it, so whoever steers into him is the player.
export function clash(car: Car, b: Point & { velocity: Point }, dt: number, steady = false): Clash | null {
  const own = b.velocity;
  if (car.distanceTo(b) > U.radius + U.ram.touch) return null;
  // from where he was before this step: a fast one may be deep inside already
  const out = car.outward({ x: b.x - (own.x - car.vx) * dt, z: b.z - (own.z - car.vz) * dt });
  const into = car.vx * out.x + car.vz * out.z;
  const speed = into - (own.x * out.x + own.z * out.z);
  if (speed < U.ram.closing) return null; // they ride side by side, or apart
  if (steady && speed >= U.flank.swipe) return { kind: car.speed >= U.ram.kill ? "kill" : "knock", speed, out };
  return { kind: into >= U.ram.kill ? "kill" : into >= U.ram.knock ? "knock" : "attack", speed, out };
}
