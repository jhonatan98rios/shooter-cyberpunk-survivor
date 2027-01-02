import { URUBU } from "../config/machines";
import { groundAt } from "../core/ground";
import type { Car } from "./car";

// What a motorcycle does that a car does not: it leans into a bend, falls over onto its side and leaves the ground over
// a crest. It moves as the Urubus do (machines/rider-brain.ts), with the steering and the crashes of a car. Pure.

// 0..1: how far something with this lean (rad) lies on its side.
export const lyingShare = (lean: number) => Math.max(0, (Math.abs(lean) - URUBU.lean) / (URUBU.fall.lean - URUBU.lean));

// Health he loses in a crash at `speed` (m/s), and whether it throws him off. Null: it only slows him down.
export function fallDamage(car: Car, speed: number): number | null {
  const fall = car.type.bike?.fall;
  return !fall || speed < fall.from ? null : Math.min(fall.most, fall.damage * speed * speed);
}

// turned: rad its nose went round in this frame.
export function tilt(car: Car, turned: number, dt: number) {
  const bike = car.type.bike;
  if (!bike || dt <= 0) return;
  const to = car.lying ? (car.lean > 0 ? 1 : -1) * URUBU.fall.lean : Math.max(-URUBU.lean, Math.min(URUBU.lean, ((turned / dt) * car.speed) / 28));
  car.lean += (to - car.lean) * Math.min(1, (car.lying ? bike.fallRate : bike.leanRate) * dt);
}

// How high it is after this frame. y: m, before it. floor: m, what is under it now.
export function hop(car: Car, y: number, floor: number, dt: number): number {
  const bike = car.type.bike;
  if (!bike || dt <= 0) return y;
  car.lift -= bike.gravity * dt;
  y += car.lift * dt;
  if (y <= floor) {
    y = floor;
    const climb = (groundAt(car.x, car.z) - groundAt(car.x - car.vx * dt, car.z - car.vz * dt)) / dt;
    car.lift = Math.max(-12, Math.min(7, climb)); // the slope it rides up throws it on
  }
  car.airborne = y > floor + 0.05;
  return y;
}
