import type { Pose } from "../../cars/car";
import { PARKING, type CarType } from "../../config/cars";
import { mulberry32 } from "../../core/math";
import { parkAlong } from "../kerbside";
import { CROSSING, spans, STREET_HALF } from "./plan";

// Parked cars along both kerbs, clear of the crossings and of the ends of the street.
export function parkingSpots(type: CarType): Pose[] {
  const rng = mulberry32(PARKING.seed);
  const spots: Pose[] = [];
  for (const s of [-1, 1]) {
    for (const [x0, x1] of spans(CROSSING.clear)) parkAlong(spots, type, rng, x0 + 1, x1 - 1, STREET_HALF, (x, d) => ({ x, z: s * d, yaw: (s * Math.PI) / 2 }));
  }
  return spots;
}
