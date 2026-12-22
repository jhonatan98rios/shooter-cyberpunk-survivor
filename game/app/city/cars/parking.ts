import { PARKING, type CarType } from "../config/cars";
import { mulberry32, rand, randIn } from "../core/math";
import { AV_HALF, AVENUES, avenueSpans, CONNECTOR_X, CONNECTOR_Z0, CONNECTOR_Z1, CROSS_HALF, CROSS_LEN, NORTH_STUB_X, PLAY_HALF_X } from "../plan";
import type { Pose } from "./car";

// Where cars are parked: along every kerb, facing the way the traffic goes (it drives on the right), with
// random gaps from a fixed seed. Pure, so it is unit tested.
export function parkingSpots(type: CarType): Pose[] {
  const P = PARKING;
  const rng = mulberry32(P.seed);
  const spots: Pose[] = [];
  const inset = P.kerbGap + type.half.x;

  // fills a0..a1 along a road; put() turns a distance along it and one from its axis into a pose
  const fill = (a0: number, a1: number, half: number, put: (along: number, across: number) => Pose) => {
    for (let a = a0 + type.half.z + rand(0, P.gap[0], rng); a + type.half.z <= a1; a += 2 * type.half.z + randIn(P.gap, rng)) {
      spots.push(put(a, half - inset - rand(0, P.jitter, rng)));
    }
  };

  for (const { z } of AVENUES) {
    for (const s of [-1, 1]) {
      for (const [x0, x1] of avenueSpans(z, "any", P.junctionClear, -PLAY_HALF_X + P.endMargin, PLAY_HALF_X - P.endMargin)) {
        fill(x0, x1, AV_HALF, (x, d) => ({ x, z: z + s * d, yaw: (s * Math.PI) / 2 }));
      }
    }
  }
  const streets = [
    ...CONNECTOR_X.map((x) => ({ x, z0: CONNECTOR_Z0 + P.junctionClear / 2, z1: CONNECTOR_Z1 - P.junctionClear / 2 })),
    { x: NORTH_STUB_X, z0: -CROSS_LEN + P.endMargin, z1: -AV_HALF - P.junctionClear / 2 },
  ];
  for (const { x, z0, z1 } of streets) {
    for (const s of [-1, 1]) fill(z0, z1, CROSS_HALF, (z, d) => ({ x: x + s * d, z, yaw: s > 0 ? Math.PI : 0 }));
  }
  return spots;
}
