import { ASSETS } from "../../config/assets";
import type { HouseKind } from "../../config/buildings";
import type { Pose } from "../../cars/car";
import { LAMP } from "../../config/world";
import type { Rect } from "../../core/collision";
import { mulberry32, rand } from "../../core/math";
import { createNav, type Point, type Road } from "../../enemies/nav";
import type { Lot } from "../lot";
import type { House, View } from "../types";

// The suburb, for running over the roofs: two parallel streets along x, joined at both ends by a street along z, so that
// the four are a ring, and by lanes through the block between them. Two rows of low houses along every side of the two
// streets, groceries among them. The housing block closes the east end, the house of the crime boss the west one.
// Pure, so it is unit tested. Units: metres.

export const STREET_HALF = 7; // the asphalt is 14 m wide
export const SIDEWALK_W = 3;
export const HOUSE_LINE = STREET_HALF + SIDEWALK_W; // from the middle of a street to the fronts of its houses
const DEPTH = [8, 10] as const; // of a house
const YARD = 3; // between the deepest houses of two rows
export const STREET_Z = HOUSE_LINE + DEPTH[1] + YARD / 2; // the two streets are centred on z = -STREET_Z and STREET_Z
export const END_X = 130; // the streets that join them on x = -END_X and END_X
export const LENGTH = END_X - STREET_HALF; // the two streets run from x = -LENGTH to LENGTH, up to the asphalt of the others
export const BLOCK_X = END_X - HOUSE_LINE; // the block between them
export const FRONT_X = END_X + HOUSE_LINE; // the fronts at both ends
export const SIDES = [-1, 1] as const; // north and south: of the ring, or the two streets

export const LANES = [-72, -24, 24, 72]; // x of the lanes through the block
export const LANE_HALF = 2.5;
export const CROSSINGS = LANES; // zebra crossings on both streets, where the lanes come out
export const CROSSING = { half: 1.5, stop: 4, clear: 9 }; // m from its middle: the stripes, the stop lines, and where lines, LEDs and parked cars keep away

type Kind = { kind: HouseKind; heights: readonly number[]; width: readonly [number, number] }; // width: along the street
// The super jump reaches 4 m from the street: every other roof is reached over a lower one, so 4 comes twice as often.
const HOUSE: Kind = { kind: "house", heights: [4, 4, 4.5, 5, 5.5, 6], width: [8, 13] };
const SHOP: Kind = { kind: "shop", heights: [6.5, 7, 7.5, 8], width: [13, 18] };
const SHOP_EVERY = 5; // buildings of a row on a street
const ALLEY = [1.5, 5] as const; // between two neighbours: he can jump over any of them
const TYPICAL = 14; // m a house and its alley take

export const BACK_LINE = HOUSE_LINE + DEPTH[1] + YARD; // from the middle of a street to the outer second row
export const EDGE_Z = STREET_Z + BACK_LINE + DEPTH[1] + 6;
export const WEST = -FRONT_X - 38;
export const EAST = FRONT_X + ASSETS.soviet.d + 6;

// ---- Buildings with a model ----
// The groceries stand in the outer rows, which are deep enough. Each takes the place of a house in both of them, with an alley on each side.
const GROCERY = { x: { "-1": [-96, 0, 100], "1": [-48, 48, 112] }, wall: 8.6, slot: 12, ground: -0.24 }; // wall, slot: m from its middle; ground: its floor is 0.3 m thick, this brings it down to the sidewalk
export const LOTS: Lot[] = [
  ...SIDES.flatMap((s) => GROCERY.x[s].map((c, i): Lot => ({ id: `${s < 0 ? "N" : "S"}G${i + 1}`, asset: "grocery", side: s < 0 ? "N" : "S", c, line: s * (STREET_Z + HOUSE_LINE), w: ASSETS.grocery.w, d: ASSETS.grocery.d, y: GROCERY.ground }))),
  { id: "HB", asset: "soviet", side: "E", c: 0, line: FRONT_X, w: ASSETS.soviet.w, d: ASSETS.soviet.d, y: 0 },
];
export const HOUSING_BLOCK = LOTS.length - 1; // its place in LOTS

// ---- Houses ----
type Span = [number, number];
// Pieces of x0..x1 without `half` m on each side of the cuts.
const between = (cuts: readonly number[], half: number, x0: number, x1: number): Span[] => {
  const inside = cuts.filter((c) => c > x0 && c < x1);
  return [x0, ...inside.map((c) => c + half)].map((a, i): Span => [a, i < inside.length ? inside[i] - half : x1]).filter(([a, b]) => b > a);
};

// Houses side by side from one end of every span to the other. line: z of their fronts; back: which way along z they go from there.
function row(line: number, back: 1 | -1, spans: readonly Span[], shops: boolean, rng: () => number): House[] {
  const houses: House[] = [];
  for (const [from, to] of spans) {
    const alleys = Array.from({ length: Math.max(1, Math.round((to - from) / TYPICAL)) - 1 }, () => rand(ALLEY[0], ALLEY[1], rng));
    const own = [...alleys, 0].map((alley) => {
      const { kind, heights, width } = shops && houses.length % SHOP_EVERY === 2 ? SHOP : HOUSE;
      const fit = heights.filter((h) => h !== houses.at(-1)?.h); // two neighbours are never equally high
      const house: House = { x: 0, z: 0, sx: rand(width[0], width[1], rng), sz: rand(DEPTH[0], DEPTH[1], rng), h: fit[Math.floor(rng() * fit.length)], kind };
      houses.push(house);
      return { house, alley };
    });
    const sum = (of: (o: (typeof own)[number]) => number) => own.reduce((total, o) => total + of(o), 0);
    const k = (to - from - sum((o) => o.alley)) / sum((o) => o.house.sx); // all a little wider or narrower, so that they fill it
    let x = from;
    for (const { house, alley } of own) {
      house.sx *= k;
      house.x = x + house.sx / 2;
      house.z = line + (back * house.sz) / 2;
      x += house.sx + alley;
    }
  }
  return houses;
}

const rng = mulberry32(9043);
export const HOUSES: House[] = [
  ...SIDES.flatMap((s) => [
    ...row(s * (STREET_Z + HOUSE_LINE), s, between(GROCERY.x[s], GROCERY.slot, -FRONT_X + 2, FRONT_X - 2), true, rng),
    ...row(s * (STREET_Z + BACK_LINE), s, between(GROCERY.x[s], GROCERY.slot, WEST + 6, EAST - 6), false, rng),
    ...row(s * (STREET_Z - HOUSE_LINE), s < 0 ? 1 : -1, between(LANES, LANE_HALF, -BLOCK_X, BLOCK_X), true, rng),
  ]),
  // across the west end, on both sides of the big house
  ...SIDES.flatMap((s): House[] => [
    { x: -FRONT_X - 6, z: s * 22.5, sx: 10, sz: 9, h: s < 0 ? 4.5 : 5.5, kind: "house" },
    { x: -FRONT_X - 6, z: s * 35, sx: 10, sz: 9, h: s < 0 ? 5 : 4, kind: "house" },
    { x: -FRONT_X - 20, z: s * 24, sx: 10, sz: 12, h: 6, kind: "house" },
    { x: -FRONT_X - 20, z: s * 37, sx: 10, sz: 9, h: 4.5, kind: "house" },
  ]),
];

// The house of the crime boss: a big block with two low wings around a forecourt. The way up is over a wing.
export const MANSION: House[] = [
  { x: -FRONT_X - 23, z: 0, sx: 18, sz: 30, h: 8, kind: "mansion" },
  ...SIDES.map((s) => ({ x: -FRONT_X - 9, z: s * 11, sx: 10, sz: 8, h: 4, kind: "house" as const })),
];

// ---- Lamp posts, on the kerb side of the sidewalks, staggered. toRoad: which way their arm reaches, across the street ----
export type LampSpot = Point & { axis: "x" | "z"; toRoad: 1 | -1 }; // axis: the way its street runs
const lampsAlong = (street: number, side: 1 | -1): LampSpot[] => {
  const first = -LENGTH + 5 + (side > 0 ? LAMP.stagger : 0);
  return Array.from({ length: Math.ceil((LENGTH - 4 - first) / LAMP.spacing) }, (_, i) => ({ x: first + i * LAMP.spacing, z: street * STREET_Z + side * (STREET_HALF + 0.9), axis: "x", toRoad: side < 0 ? 1 : -1 }));
};
export const STREET_LAMPS = SIDES.map((street) => SIDES.map((side) => lampsAlong(street, side))); // [north or south street][its north or south kerb]
export const LAMP_SPOTS: LampSpot[] = [
  ...STREET_LAMPS.flat(2),
  ...SIDES.flatMap((s): LampSpot[] => [-15, 15].map((z) => ({ x: s * (END_X + STREET_HALF + 0.9), z, axis: "z", toRoad: s < 0 ? 1 : -1 }))),
  ...SIDES.map((s): LampSpot => ({ x: s * (END_X - STREET_HALF - 0.9), z: 5, axis: "z", toRoad: s })),
];

// ---- The wall around it. He does not get over it, however high he jumps ----
export const WALL_H = 4; // as drawn
const WALL = 0.6; // thick
export const FENCES = [
  ...[WEST, EAST].map((x) => ({ x, z: 0, sx: WALL, sz: 2 * EDGE_Z + WALL })),
  ...SIDES.map((s) => ({ x: (WEST + EAST) / 2, z: s * EDGE_Z, sx: EAST - WEST + WALL, sz: WALL })),
];

// ---- Ground ----
export const RING = { outer: { x: END_X + STREET_HALF, z: STREET_Z + STREET_HALF }, inner: { x: LENGTH, z: STREET_Z - STREET_HALF } }; // half sizes: the asphalt lies between the two
// Everything as high as a kerb.
const block = STREET_Z - HOUSE_LINE; // half its depth
export const PAVED: Rect[] = [
  ...SIDES.flatMap((s): Rect[] => {
    const across = (a: number, b: number) => ({ z0: Math.min(s * a, s * b), z1: Math.max(s * a, s * b) });
    const end = { x0: Math.min(s * BLOCK_X, s * LENGTH), x1: Math.max(s * BLOCK_X, s * LENGTH) };
    return [
      { x0: WEST, x1: EAST, ...across(RING.outer.z, STREET_Z + HOUSE_LINE) },
      { x0: -LENGTH, x1: LENGTH, ...across(block, RING.inner.z) },
      { ...end, z0: -block, z1: block },
    ];
  }),
  { x0: WEST, x1: -RING.outer.x, z0: -RING.outer.z, z1: RING.outer.z }, // the forecourt of the big house
  { x0: RING.outer.x, x1: EAST, z0: -RING.outer.z, z1: RING.outer.z }, // in front of the housing block
  ...LANES.map((x) => ({ x0: x - LANE_HALF, x1: x + LANE_HALF, z0: -block, z1: block })),
];
export const onKerb = (x: number, z: number): boolean => PAVED.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

// Pieces of a street between the crossings, `clear` m away from each.
export const spans = (clear: number): Span[] => between(CROSSINGS, clear, -LENGTH, LENGTH);

// ---- Ways ----
const corners = (z: number): Point[] => [{ x: -END_X, z }, { x: END_X, z }];
export const NAV = createNav([
  ...SIDES.map((s): Road => ({ axis: "x", centre: s * STREET_Z, min: -END_X, max: END_X, half: STREET_HALF, nodes: corners(s * STREET_Z) })),
  ...SIDES.map((s): Road => ({ axis: "z", centre: s * END_X, min: -STREET_Z, max: STREET_Z, half: STREET_HALF, nodes: SIDES.map((t) => ({ x: s * END_X, z: t * STREET_Z })) })),
]);

// On foot there are more: the yards between the rows, a way along the wall all around, the lanes, and every few metres
// an alley through a row.
const YARD_Z = STREET_Z + HOUSE_LINE + DEPTH[1] + YARD / 2; // middle of the outer yards; the one in the block is on z = 0
const ROUND = { z: EDGE_Z - 3, west: WEST + 3, east: EAST - 3 };
const ALLEY_WAY = { every: 24, narrowest: 2, last: END_X - 5 }; // m; last: x of the outermost ones
type Way = { x: number; half: number };
// Gaps of the row with its fronts on z = line, far enough from the ways there are already.
const alleys = (line: number, back: number, known: readonly Way[]): Way[] => {
  const found: Way[] = [...known];
  const inRow = HOUSES.filter((h) => Math.abs(h.x) < FRONT_X && Math.abs(h.z - (back * h.sz) / 2 - line) < 0.1).sort((a, b) => a.x - b.x);
  inRow.slice(1).forEach((h, i) => {
    const [from, to] = [inRow[i].x + inRow[i].sx / 2, h.x - h.sx / 2];
    const x = (from + to) / 2;
    if (to - from < ALLEY_WAY.narrowest || to - from > ALLEY[1] + 0.1 || Math.abs(x) > ALLEY_WAY.last) return; // a wider one is the place of a grocery
    if (found.every((f) => Math.abs(f.x - x) >= ALLEY_WAY.every)) found.push({ x, half: (to - from) / 2 });
  });
  return found.slice(known.length);
};
const byX = (a: { x: number }, b: { x: number }) => a.x - b.x;
const across = (way: Way, zs: number[]): Road => ({ axis: "z", centre: way.x, min: zs[0], max: zs[zs.length - 1], half: way.half, nodes: zs.map((z) => ({ x: way.x, z })) });

const FOOT: Road[] = (() => {
  const roads: Road[] = [];
  const lanes = LANES.map((x): Way => ({ x, half: LANE_HALF }));
  const middle: Point[] = lanes.map(({ x }) => ({ x, z: 0 }));
  for (const w of lanes) roads.push(across(w, [-STREET_Z, 0, STREET_Z]));
  for (const s of SIDES) {
    const street = s * STREET_Z;
    const beside = GROCERY.x[s].flatMap((c) => SIDES.map((t): Way => ({ x: c + (t * (GROCERY.wall + GROCERY.slot)) / 2, half: (GROCERY.slot - GROCERY.wall) / 2 })));
    const front = alleys(s * (STREET_Z + HOUSE_LINE), s, beside);
    const behind = alleys(s * (STREET_Z + BACK_LINE), s, beside);
    const inner = alleys(s * (STREET_Z - HOUSE_LINE), -s, lanes);
    const sorted = (...zs: number[]) => zs.sort((a, b) => a - b);
    for (const w of beside) roads.push(across(w, sorted(street, s * YARD_Z, s * ROUND.z)));
    for (const w of front) roads.push(across(w, sorted(street, s * YARD_Z)));
    for (const w of behind) roads.push(across(w, sorted(s * YARD_Z, s * ROUND.z)));
    for (const w of inner) roads.push(across(w, sorted(street, 0)));
    middle.push(...inner.map(({ x }) => ({ x, z: 0 })));
    const at = (z: number, ways: readonly { x: number }[]) => ways.map(({ x }) => ({ x, z })).sort(byX);
    // the streets first: where two ways are equally near, they count
    roads.unshift({ axis: "x", centre: street, min: -END_X, max: END_X, half: STREET_HALF, nodes: [...at(street, [...lanes, ...beside, ...front, ...inner]), ...corners(street)].sort(byX) });
    const all = at(s * YARD_Z, [...beside, ...front, ...behind]);
    for (const [x0, x1] of between(GROCERY.x[s], GROCERY.wall, -FRONT_X + 2, FRONT_X - 2)) roads.push({ axis: "x", centre: s * YARD_Z, min: x0, max: x1, half: YARD / 2, nodes: all.filter(({ x }) => x > x0 && x < x1) });
    roads.push({ axis: "x", centre: s * ROUND.z, min: ROUND.west, max: ROUND.east, half: 2.5, nodes: at(s * ROUND.z, [{ x: ROUND.west }, ...beside, ...behind, { x: ROUND.east }]) });
  }
  roads.push({ axis: "x", centre: 0, min: -END_X, max: END_X, half: YARD / 2, nodes: [...middle, ...corners(0)].sort(byX) });
  for (const s of SIDES) roads.push(across({ x: s * END_X, half: STREET_HALF }, [-STREET_Z, 0, STREET_Z]));
  for (const x of [ROUND.west, ROUND.east]) roads.push(across({ x, half: 2 }, [-ROUND.z, ROUND.z]));
  return roads;
})();
export const FOOT_NAV = createNav(FOOT);
export const YARDS_Z = [-ROUND.z, -YARD_Z, 0, YARD_Z, ROUND.z]; // the ways along x that are not streets

export const START: Pose = { x: -LENGTH + 25, z: -STREET_Z, yaw: -Math.PI / 2 }; // in the middle of the north street, looking along it

export const VIEWS: Record<"aerial" | "street" | "top", View> = {
  aerial: { pos: [-120, 60, 95], target: [10, 0, 0], fog: 0.002 },
  street: { pos: [START.x, 1.7, START.z], target: [30, 3, START.z], fog: 0.0042 },
  top: { pos: [0, 330, 0.01], target: [0, 0, 0], fog: 0.0004 },
};
