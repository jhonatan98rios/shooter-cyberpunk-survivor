import type { Pose } from "../../cars/car";
import { mulberry32, rand } from "../../core/math";
import { createNav } from "../../enemies/nav";
import type { House, View } from "../types";

// The suburb, a first sketch to try running over the roofs: one flat street along x with two rows of plain houses on
// each side. Pure, so it is unit tested. Units: metres.

export const STREET_HALF = 7; // the asphalt is 14 m wide, its middle on z = 0
export const SIDEWALK_W = 3; // flat, no kerb
export const HOUSE_LINE = STREET_HALF + SIDEWALK_W; // the fronts of the first row
export const LENGTH = 150; // the street runs from x = -LENGTH to LENGTH

const HEIGHTS = [3, 3.5, 4, 4.5, 5]; // the super jump reaches 4 m from the street, so the two highest need a lower roof first
const WIDTH = [8, 13] as const; // along the street
const DEPTH = [8, 10] as const;
const ALLEY = [1.5, 5] as const; // between two neighbours: he can jump over any of them
const YARD = 3; // between the deepest house of the first row and the second row

function row(side: 1 | -1, line: number, rng: () => number): House[] {
  const houses: House[] = [];
  let last = -1; // two neighbours are never equally high
  for (let x = -LENGTH + 4; ; ) {
    const sx = rand(WIDTH[0], WIDTH[1], rng);
    if (x + sx > LENGTH - 4) return houses;
    const sz = rand(DEPTH[0], DEPTH[1], rng);
    const pick = Math.floor(rng() * (HEIGHTS.length - (last < 0 ? 0 : 1)));
    last = last >= 0 && pick >= last ? pick + 1 : pick;
    houses.push({ x: x + sx / 2, z: side * (line + sz / 2), sx, sz, h: HEIGHTS[last] });
    x += sx + rand(ALLEY[0], ALLEY[1], rng);
  }
}

const rng = mulberry32(9043);
const BACK_LINE = HOUSE_LINE + DEPTH[1] + YARD;
export const HOUSES: House[] = ([1, -1] as const).flatMap((side) => [...row(side, HOUSE_LINE, rng), ...row(side, BACK_LINE, rng)]);

// The wall around it. He does not get over it, however high he jumps.
export const EDGE_X = LENGTH + 2;
export const EDGE_Z = BACK_LINE + DEPTH[1] + 6;
export const WALL_H = 6; // as drawn
const WALL = 0.6; // thick
export const FENCES = [
  ...[-1, 1].map((s) => ({ x: s * EDGE_X, z: 0, sx: WALL, sz: 2 * EDGE_Z + WALL })),
  ...[-1, 1].map((s) => ({ x: 0, z: s * EDGE_Z, sx: 2 * EDGE_X + WALL, sz: WALL })),
];

export const NAV = createNav([{ axis: "x", centre: 0, min: -LENGTH, max: LENGTH, half: STREET_HALF, nodes: [{ x: -LENGTH, z: 0 }, { x: LENGTH, z: 0 }] }]);

export const START: Pose = { x: -LENGTH + 20, z: 0, yaw: -Math.PI / 2 }; // in the middle of the street, looking along it

export const VIEWS: Record<"aerial" | "street" | "top", View> = {
  aerial: { pos: [-120, 45, 75], target: [-20, 0, 0], fog: 0.002 },
  street: { pos: [-LENGTH + 20, 1.7, 0], target: [0, 3, 0], fog: 0.0042 },
  top: { pos: [0, 260, 0.01], target: [0, 0, 0], fog: 0.0004 },
};
