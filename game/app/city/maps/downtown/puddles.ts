import * as THREE from "three";
import type { RoadMask } from "../../world/puddles";
import { AV2_Z, AV_HALF, BEND_X, BUILD_LINE, CONNECTOR_X, CROSS_HALF, CROSS_LEN, NORTH_STUB_X, SIDE_X } from "./plan";

// Where puddles may lie: on the ring of avenues, the connectors and the stub.
export const PUDDLE_ROADS: RoadMask = {
  area: { x0: -SIDE_X - AV_HALF, x1: SIDE_X + AV_HALF, z0: -CROSS_LEN, z1: AV2_Z + AV_HALF }, // the north stub end to A2's south kerb
  uniforms: {
    avHalf: { value: AV_HALF },
    // the ring of avenues, as in plan.ts ringDistance: centre (z), half size of the rectangle its bends turn around, bend radius
    ringZ: { value: AV2_Z / 2 },
    ringHalf: { value: new THREE.Vector2(BEND_X, AV2_Z / 2 - BUILD_LINE) },
    ringBend: { value: BUILD_LINE },
    crossX: { value: [...CONNECTOR_X, NORTH_STUB_X] }, // connector centres (x); the stub shares x with a connector
    crossZ0: { value: -CROSS_LEN }, // connector band applies between these z
    crossZ1: { value: AV2_Z },
    crossHalf: { value: CROSS_HALF },
  },
  declare: /* glsl */ `    uniform float avHalf;
    uniform float ringZ;
    uniform vec2 ringHalf;
    uniform float ringBend;
    uniform float crossX[4];
    uniform float crossZ0;
    uniform float crossZ1;
    uniform float crossHalf;`,
  mask: /* glsl */ `      // Road only: the ring of avenues and the cross-street bands, a little inside the kerbs.
      vec2 q = abs(p - vec2(0.0, ringZ)) - ringHalf;
      float ring = abs(min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - ringBend);
      float road = 1.0 - smoothstep(avHalf - 1.0, avHalf - 0.4, ring);
      float inCross = step(crossZ0, p.y) * step(p.y, crossZ1);
      for (int i = 0; i < 4; i++) {
        road = max(road, inCross * (1.0 - smoothstep(crossHalf - 1.0, crossHalf - 0.4, abs(p.x - crossX[i]))));
      }`,
};
