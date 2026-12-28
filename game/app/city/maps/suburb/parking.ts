import type { Pose } from "../../cars/car";
import { PARKING, type CarType } from "../../config/cars";
import { mulberry32 } from "../../core/math";
import { parkAlong } from "../kerbside";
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
