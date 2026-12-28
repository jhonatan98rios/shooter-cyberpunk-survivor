import type { Pose } from "../../cars/car";
import { mulberry32, rand } from "../../core/math";
import { createNav } from "../../enemies/nav";
import type { House, View } from "../types";

// The suburb, a first sketch to try running over the roofs: one flat street along x with two rows of plain houses on
// each side, shops among the first ones, and the house of the crime boss across its east end. Pure, so it is unit tested. Units: metres.

export const STREET_HALF = 7; // the asphalt is 14 m wide, its middle on z = 0
export const SIDEWALK_W = 3; // flat, no kerb
export const HOUSE_LINE = STREET_HALF + SIDEWALK_W; // the fronts of the first row
export const LENGTH = 150; // the street runs from x = -LENGTH to LENGTH

type Kind = { heights: readonly number[]; width: readonly [number, number] }; // width: along the street
// The super jump reaches 4 m from the street: every other roof is reached over a lower one, so 4 comes twice as often.
const HOUSE: Kind = { heights: [4, 4, 4.5, 5, 5.5, 6], width: [8, 13] };
const SHOP: Kind = { heights: [6.5, 7, 7.5, 8], width: [13, 18] };
const SHOP_EVERY = 5; // buildings of the first row
const DEPTH = [8, 10] as const;
const ALLEY = [1.5, 5] as const; // between two neighbours: he can jump over any of them
const YARD = 3; // between the deepest house of the first row and the second row

function row(side: 1 | -1, line: number, shops: boolean, rng: () => number): House[] {
  const houses: House[] = [];
  for (let x = -LENGTH + 4; ; ) {
    const { heights, width } = shops && houses.length % SHOP_EVERY === 2 ? SHOP : HOUSE;
    const sx = rand(width[0], width[1], rng);
    if (x + sx > LENGTH - 4) return houses;
    const sz = rand(DEPTH[0], DEPTH[1], rng);
    const fit = heights.filter((h) => h !== houses.at(-1)?.h); // two neighbours are never equally high
    houses.push({ x: x + sx / 2, z: side * (line + sz / 2), sx, sz, h: fit[Math.floor(rng() * fit.length)] });
    x += sx + rand(ALLEY[0], ALLEY[1], rng);
  }
}

const rng = mulberry32(9043);
const BACK_LINE = HOUSE_LINE + DEPTH[1] + YARD;
export const HOUSES: House[] = [
  ...([1, -1] as const).flatMap((side) => [...row(side, HOUSE_LINE, true, rng), ...row(side, BACK_LINE, false, rng)]),
  // two across the west end, behind his start
  { x: -LENGTH - 6, z: -5.5, sx: 10, sz: 9, h: 4.5 },
  { x: -LENGTH - 6, z: 5.5, sx: 10, sz: 9, h: 5.5 },
];

// The house of the crime boss closes the east end: a big block with two low wings around a forecourt. The way up is
// over a wing.
export const MANSION: House[] = [
  { x: LENGTH + 23, z: 0, sx: 18, sz: 30, h: 8 },
  ...[-1, 1].map((s) => ({ x: LENGTH + 9, z: s * 11, sx: 10, sz: 8, h: 4 })),
];

// The wall around it. He does not get over it, however high he jumps.
export const WEST = -LENGTH - 16;
export const EAST = LENGTH + 38;
export const EDGE_Z = BACK_LINE + DEPTH[1] + 6;
export const WALL_H = 4; // as drawn
const WALL = 0.6; // thick
export const FENCES = [
  ...[WEST, EAST].map((x) => ({ x, z: 0, sx: WALL, sz: 2 * EDGE_Z + WALL })),
  ...[-1, 1].map((s) => ({ x: (WEST + EAST) / 2, z: s * EDGE_Z, sx: EAST - WEST + WALL, sz: WALL })),
];

export const NAV = createNav([{ axis: "x", centre: 0, min: -LENGTH, max: LENGTH, half: STREET_HALF, nodes: [{ x: -LENGTH, z: 0 }, { x: LENGTH, z: 0 }] }]);

export const START: Pose = { x: -LENGTH + 20, z: 0, yaw: -Math.PI / 2 }; // in the middle of the street, looking along it

export const VIEWS: Record<"aerial" | "street" | "top", View> = {
  aerial: { pos: [-120, 45, 75], target: [-20, 0, 0], fog: 0.002 },
  street: { pos: [-LENGTH + 20, 1.7, 0], target: [0, 3, 0], fog: 0.0042 },
  top: { pos: [0, 260, 0.01], target: [0, 0, 0], fog: 0.0004 },
};
