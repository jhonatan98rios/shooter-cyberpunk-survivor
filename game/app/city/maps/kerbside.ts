import type { Pose } from "../cars/car";
import { PARKING, type CarType } from "../config/cars";
import { rand, randIn } from "../core/math";

// Parks cars along one kerb, with random gaps: fills a0..a1 along a road that is `half` wide from its axis to the kerb.
// put() turns a distance along it and one from its axis into a pose.
export function parkAlong(spots: Pose[], type: CarType, rng: () => number, a0: number, a1: number, half: number, put: (along: number, across: number) => Pose) {
  const P = PARKING;
  const inset = P.kerbGap + type.half.x;
  for (let a = a0 + type.half.z + rand(0, P.gap[0], rng); a + type.half.z <= a1; a += 2 * type.half.z + randIn(P.gap, rng)) {
    spots.push(put(a, half - inset - rand(0, P.jitter, rng)));
  }
}
