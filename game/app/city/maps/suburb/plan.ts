import { ASSETS, type AssetKey } from "../../config/assets";
import type { Pose } from "../../cars/car";
import { KERB_H, LAMP } from "../../config/world";
import type { Rect } from "../../core/collision";
import { mulberry32, rand } from "../../core/math";
import { createNav, type Point, type Road } from "../../enemies/nav";
import { shapeOf, type Lot, type Side } from "../lot";
import type { House, View } from "../types";

// The suburb, for running over the roofs: two parallel streets along x, joined at both ends by a street along z, so that
// the four are a ring, and by lanes through the block between them. Two rows of low houses along every side of the two
// streets, with one market, one workshop and one grocery among them. The housing block closes the east end, the house of the crime boss the west one.
// Pure, so it is unit tested. Units: metres.

export const STREET_HALF = 7; // the asphalt is 14 m wide
export const SIDEWALK_W = 3;
export const HOUSE_LINE = STREET_HALF + SIDEWALK_W; // from the middle of a street to the fronts of its houses
const DEPTH = 10; // m a row takes: the houses are 9 m deep, and there is a step behind them
const YARD = 3; // between two rows
export const STREET_Z = HOUSE_LINE + DEPTH + YARD / 2; // the two streets are centred on z = -STREET_Z and STREET_Z
export const END_X = 130; // the streets that join them on x = -END_X and END_X
export const LENGTH = END_X - STREET_HALF; // the two streets run from x = -LENGTH to LENGTH, up to the asphalt of the others
export const BLOCK_X = END_X - HOUSE_LINE; // the block between them
export const FRONT_X = END_X + HOUSE_LINE; // the fronts at both ends
export const SIDES = [-1, 1] as const; // north and south: of the ring, or the two streets

export const LANES = [-72, -24, 24, 72]; // x of the lanes through the block
export const LANE_HALF = 2.5;
export const CROSSINGS = LANES; // zebra crossings on both streets, where the lanes come out
export const CROSSING = { half: 1.5, stop: 4, clear: 9 }; // m from its middle: the stripes, the stop lines, and where lines, LEDs and parked cars keep away

export const BACK_LINE = HOUSE_LINE + DEPTH + YARD; // from the middle of a street to the outer second row
export const EDGE_Z = STREET_Z + BACK_LINE + DEPTH + 6;
export const WEST = -FRONT_X - 38;
export const EAST = FRONT_X + ASSETS.soviet.d + 6;

// ---- Buildings ----
type Span = [number, number];
type Cut = { c: number; half: number };
// Pieces of x0..x1 without `half` m on each side of the cuts.
const between = (cuts: readonly Cut[], x0: number, x1: number): Span[] => {
  const inside = cuts.filter(({ c }) => c > x0 && c < x1).sort((a, b) => a.c - b.c);
  return [x0, ...inside.map((q) => q.c + q.half)].map((a, i): Span => [a, i < inside.length ? inside[i].c - inside[i].half : x1]).filter(([a, b]) => b - a > 1e-6);
};
const cuts = (at: readonly number[], half: number): Cut[] => at.map((c) => ({ c, half }));

// Their floors are as high as the sidewalk, on ground that is lower: how far each model reaches below its floor.
const GROUND = { house: KERB_H - 0.2, grocery: -0.24 };
// A building with its walls (the first of ASSETS.solids) on `line`: its eaves, and what the shops put out, are over the sidewalk.
const put = (id: string, asset: AssetKey, side: Side, c: number, line: number): Lot => {
  const { w, d, solids } = ASSETS[asset];
  const out = side === "N" || side === "W" ? 1 : -1; // from the walls to the street
  return { id, asset, side, c, line: line + out * solids![0].d[0], w, d, y: GROUND.house };
};

// In the outer rows some are deeper than one row and take the place of a house in both. Each has an alley on both sides.
// wall, slot: m from its middle, without and with the alleys.
type Deep = { c: number; asset: "grocery" | "house_03"; wall: number; slot: number };
const grocery = (c: number): Deep => ({ c, asset: "grocery", wall: 8.6, slot: 12 });
const narrow = (c: number): Deep => ({ c, asset: "house_03", wall: 2.6, slot: 4.4 });
const DEEP = { "-1": [narrow(-60), narrow(-51.2), narrow(19.2), narrow(28)], "1": [narrow(-72), narrow(-17.8), narrow(-9), grocery(36.9)] };

const ALLEY = [2, 5] as const; // m between two neighbours: he can jump over any of them
const WIDTH = { house_01: 13, house_02: 13, market_01: 8, workshop_01: 8 }; // m, of their walls
type Shop = { span: number; at: number; asset: "market_01" | "workshop_01" }; // which house it takes the place of

// Houses side by side from one end of every span to the other. line: z of their fronts; side: of the street they are on.
function row(id: string, line: number, side: "N" | "S", spans: readonly Span[], beside: readonly Deep[], rng: () => number, shop?: Shop): Lot[] {
  const tall = beside.filter((q) => q.asset === "house_03").flatMap((q) => [q.c - q.slot, q.c + q.slot]);
  const nextToTall = (x: number) => tall.some((t) => Math.abs(t - x) < 0.01);
  const lots: Lot[] = [];
  spans.forEach(([from, to], k) => {
    const special = shop?.span === k ? shop : null;
    const spare = special ? WIDTH.house_01 - WIDTH[special.asset] : 0;
    const n = Math.max(1, Math.floor((to - from + spare + ALLEY[0]) / (WIDTH.house_01 + ALLEY[0]) + 1e-6));
    // The super jump reaches 4 m: a house of two floors is climbed over one with a single floor next to it, and one of
    // three floors over one with two.
    const assets: (keyof typeof WIDTH)[] = [];
    for (let i = 0; i < n; i++) {
      const before = assets[i - 1];
      const edge = (i === 0 && nextToTall(from)) || (i === n - 1 && nextToTall(to));
      if (special?.at === i) assets.push(special.asset);
      else if (edge) assets.push("house_02");
      else assets.push((before && before !== "house_01") || special?.at === i + 1 || (i === n - 2 && nextToTall(to)) || rng() < 0.4 ? "house_01" : "house_02");
    }
    const share = Array.from({ length: n - 1 }, () => rand(0.6, 1.4, rng));
    const sum = share.reduce((a, b) => a + b, 0);
    const free = to - from - assets.reduce((a, q) => a + WIDTH[q], 0) - (n - 1) * ALLEY[0];
    let x = from;
    assets.forEach((asset, i) => {
      lots.push(put(`${id}${lots.length + 1}`, asset, side, x + WIDTH[asset] / 2, line));
      x += WIDTH[asset] + ALLEY[0] + (free * (share[i] ?? 0)) / sum;
    });
  });
  return lots;
}

const rng = mulberry32(9043);
const slots = (s: 1 | -1): Cut[] => DEEP[s].map(({ c, slot }) => ({ c, half: slot }));
export const LOTS: Lot[] = [
  ...SIDES.flatMap((s) => {
    const [out, inner] = s < 0 ? (["N", "S"] as const) : (["S", "N"] as const);
    const front = s * (STREET_Z + HOUSE_LINE);
    return [
      ...row(`${out}F`, front, out, between(slots(s), -FRONT_X + 2, FRONT_X - 2), DEEP[s], rng, s < 0 ? { span: 0, at: 2, asset: "market_01" } : undefined),
      ...DEEP[s].map((q, i): Lot => (q.asset === "grocery" ? { id: `${out}G`, asset: q.asset, side: out, c: q.c, line: front, w: ASSETS.grocery.w, d: ASSETS.grocery.d, y: GROUND.grocery } : put(`${out}D${i + 1}`, q.asset, out, q.c, front))),
      ...row(`${out}B`, s * (STREET_Z + BACK_LINE), out, between(slots(s), WEST + 6, EAST - 6), DEEP[s], rng),
      ...row(`${out}I`, s * (STREET_Z - HOUSE_LINE), inner, between(cuts(LANES, LANE_HALF), -BLOCK_X, BLOCK_X), [], rng, s > 0 ? { span: 2, at: 1, asset: "workshop_01" } : undefined),
    ];
  }),
  // across the west end, on both sides of the big house
  ...SIDES.flatMap((s): Lot[] => {
    const at = (n: number, asset: AssetKey, z: number, back: number) => put(`W${s < 0 ? "N" : "S"}${n}`, asset, "W", s * z, -FRONT_X - back);
    return [at(1, "house_02", 23, 0), at(2, "house_03", 34, 0), at(3, "house_03", 40.5, 0), at(4, "house_01", 23, 17), at(5, "house_03", 34, 17), at(6, "house_03", 40.5, 17)];
  }),
  { id: "HB", asset: "soviet", side: "E", c: 0, line: FRONT_X, w: ASSETS.soviet.w, d: ASSETS.soviet.d, y: 0 },
];
export const HOUSING_BLOCK = LOTS.length - 1; // its place in LOTS
const WALLS = LOTS.map((l) => shapeOf(l)[0]);

// The buildings along the two streets. street, side: places in SIDES, the street and the side of it. bright: it has more
// light in front of it than the others, as every shop has.
export type Front = { lot: number; x: number; z: number; street: number; side: number; bright: boolean };
export const FRONTS: Front[] = LOTS.flatMap((l, lot) => {
  const z = Math.sign(l.line) * STREET_Z;
  const { z0, z1, x0, x1 } = WALLS[lot];
  if ((l.side !== "N" && l.side !== "S") || Math.min(Math.abs(z0 - z), Math.abs(z1 - z)) > HOUSE_LINE + 6) return [];
  return [{ lot, x: (x0 + x1) / 2, z, street: z < 0 ? 0 : 1, side: l.side === "N" ? 0 : 1, bright: !l.asset.startsWith("house") || lot % 4 === 0 }];
});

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
export const spans = (clear: number): Span[] => between(cuts(CROSSINGS, clear), -LENGTH, LENGTH);

// ---- Ways ----
const corners = (z: number): Point[] => [{ x: -END_X, z }, { x: END_X, z }];
export const NAV = createNav([
  ...SIDES.map((s): Road => ({ axis: "x", centre: s * STREET_Z, min: -END_X, max: END_X, half: STREET_HALF, nodes: corners(s * STREET_Z) })),
  ...SIDES.map((s): Road => ({ axis: "z", centre: s * END_X, min: -STREET_Z, max: STREET_Z, half: STREET_HALF, nodes: SIDES.map((t) => ({ x: s * END_X, z: t * STREET_Z })) })),
]);

// On foot there are more: the yards between the rows, a way along the wall all around, the lanes, and every few metres
// an alley through a row.
const YARD_Z = STREET_Z + HOUSE_LINE + DEPTH + YARD / 2; // middle of the outer yards; the one in the block is on z = 0
const ROUND = { z: EDGE_Z - 3, west: WEST + 3, east: EAST - 3 };
const ALLEY_WAY = { every: 24, narrowest: 1.9, last: END_X - 5 }; // m; last: x of the outermost ones
type Way = { x: number; half: number };
// Gaps of the row with its fronts on z = line, far enough from the ways there are already.
const alleys = (line: number, known: readonly Way[]): Way[] => {
  const found: Way[] = [...known];
  const inRow = WALLS.filter((r) => Math.min(Math.abs(r.z0 - line), Math.abs(r.z1 - line)) < 0.1).sort((a, b) => a.x0 - b.x0);
  inRow.slice(1).forEach((h, i) => {
    const [from, to] = [inRow[i].x1, h.x0];
    const x = (from + to) / 2;
    if (to - from < ALLEY_WAY.narrowest || to - from > ALLEY[1] + 0.1 || Math.abs(x) > ALLEY_WAY.last) return; // a wider one is the place of a deep building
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
    const beside = DEEP[s].flatMap(({ c, wall, slot }) => SIDES.map((t): Way => ({ x: c + (t * (wall + slot)) / 2, half: (slot - wall) / 2 })));
    const front = alleys(s * (STREET_Z + HOUSE_LINE), beside);
    const behind = alleys(s * (STREET_Z + BACK_LINE), beside);
    const inner = alleys(s * (STREET_Z - HOUSE_LINE), lanes);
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
    for (const [x0, x1] of between(DEEP[s].map(({ c, wall }) => ({ c, half: wall })), -FRONT_X + 2, FRONT_X - 2)) roads.push({ axis: "x", centre: s * YARD_Z, min: x0, max: x1, half: YARD / 2, nodes: all.filter(({ x }) => x > x0 && x < x1) });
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
