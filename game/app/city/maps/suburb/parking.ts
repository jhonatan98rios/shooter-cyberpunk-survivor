import type { Pose } from "../../cars/car";
import { OLD_CAR, OLD_TRUCK, PANAMERA, PARKING, type CarType } from "../../config/cars";
import { mulberry32 } from "../../core/math";
import { parkAlong } from "../kerbside";
import type { Parked } from "../types";
import { CROSSING, SIDES, spans, STREET_HALF, STREET_Z } from "./plan";

// Parked cars along both kerbs of the two streets, clear of the crossings and of the corners.
export function parkingSpots(type: CarType): Pose[] {
  const rng = mulberry32(PARKING.seed);
  const spots: Pose[] = [];
  for (const street of SIDES) {
    for (const s of SIDES) {
      for (const [x0, x1] of spans(CROSSING.clear)) parkAlong(spots, type, rng, x0 + 4, x1 - 4, STREET_HALF, (x, d) => ({ x, z: street * STREET_Z + s * d, yaw: (s * Math.PI) / 2 }));
    }
  }
  return spots;
}

// People here drive old cars. The two others are not from the neighbourhood.
const SPORTS_CARS = [3, 16]; // one on each street
const TRUCK_EVERY = 3;
// The looks of an old car: six neighbours of a type are all different.
const looks = (n: number) => ({ skin: n % 3, load: n % 2 === 0 });

// The places have room for the longest type, so any of them fits.
export function parkedCars(): Parked[] {
  let cars = 0;
  let trucks = 0;
  return parkingSpots(PANAMERA).map((pose, i) => {
    if (SPORTS_CARS.includes(i)) return { type: PANAMERA, pose };
    if ((cars + trucks) % TRUCK_EVERY === 1) return { type: OLD_TRUCK, pose, look: looks(trucks++) };
    return { type: OLD_CAR, pose, look: looks(cars++) };
  });
}
