// Design of the map, before any 3D object is placed.
// Units: metres, Y up. Two parallel avenues run along X: A1 centred on z = 0, A2 on z = AV2_Z. At both ends they
// bend 90 degrees into the side avenues (x = -SIDE_X and SIDE_X), so the four of them are one closed ring.
// Perpendicular streets at x = CONNECTOR_X join A1 and A2. The x = 0 street also continues north of A1 as a dead end.
// North side = z < 0, south side = z > 0. Every building FRONT faces the street it belongs to.
// This file is the source of truth for the numbers (see also README.md §6-§7).

// ---- Avenue cross-section (z) ----------------------------------------------------------------
export const MEDIAN_HALF = 2; //        median strip 4 m
export const LANE_W = 3.5; //           two driving lanes per direction
export const PARK_W = 3; //             parking / bus lane on each kerb
export const AV_HALF = MEDIAN_HALF + 2 * LANE_W + PARK_W; // 12 → carriageway 24 m kerb to kerb
export const SIDEWALK_W = 6;
export const BUILD_LINE = AV_HALF + SIDEWALK_W; // 18: building fronts sit exactly here

// ---- Cross street (x) ------------------------------------------------------------------------
export const CROSS_HALF = 8; //         16 m kerb to kerb
export const CROSS_SIDEWALK_W = 5;
export const CROSS_LINE = CROSS_HALF + CROSS_SIDEWALK_W; // 13: corner lots start here
export const CROSS_LEN = 140; //        asphalt length each way; dead end closed by a building
export const CROSS_END_SIDEWALK = 5; //  sidewalk strip in front of the dead-end building
export const CROSS_END = CROSS_LEN + CROSS_END_SIDEWALK; // 145: front of the dead-end buildings

// ---- Extents ---------------------------------------------------------------------------------
export const SIDE_X = 440; //           the side avenues are centred on x = ±440
export const BEND_X = SIDE_X - BUILD_LINE; //   422: A1 and A2 run straight up to here, then the bend starts
export const RING_OUT_X = SIDE_X + BUILD_LINE; // 458: building line on the outer side of the side avenues
export const PAVED_X = RING_OUT_X + 50; //      east and west edge of the paved lot ground
export const PAVED_NORTH_Z = -220; //   north edge of the paved lot ground behind A1's north row

// ---- Avenues and connectors ------------------------------------------------------------------
export const AV2_Z = 160; //            second avenue, 160 m south of the first (124 m between building lines)
export const AVENUES = [
  { id: "A1", z: 0 },
  { id: "A2", z: AV2_Z },
] as const;
export const CONNECTOR_X = [-220, 0, 220]; // x of the streets joining A1 and A2 (add or move entries to reshape the map)
export const NORTH_STUB_X = 0; //       the connector at this x also continues north of A1 as a dead end
export const PAVED_SOUTH_Z = AV2_Z + 90; //  south edge of the paved lot ground behind A2's south row
export const CONNECTOR_Z0 = AV_HALF; //          connector asphalt: from A1's south kerb ...
export const CONNECTOR_Z1 = AV2_Z - AV_HALF; //  ... to A2's north kerb

// ---- The ring's bends ------------------------------------------------------------------------
// Everything on the avenue (kerbs, median, lanes) turns around one point: the corner of the inner building lines.
// sx, sz: which way the bend bulges. A point of the bend is at (x + sx * r * sin t, z + sz * r * cos t), with t from 0
// (on A1 or A2) to 90 degrees (on the side avenue), and r = BUILD_LINE on the centre line.
// Only the look and the kerbs are round. Buildings and fences keep the square corner, as collision has only
// axis-aligned rectangles.
export type Bend = { x: number; z: number; sx: -1 | 1; sz: -1 | 1 };
export const BENDS: Bend[] = ([-1, 1] as const).flatMap((sx): Bend[] => [
  { x: sx * BEND_X, z: BUILD_LINE, sx, sz: -1 },
  { x: sx * BEND_X, z: AV2_Z - BUILD_LINE, sx, sz: 1 },
]);
// The point of a bend at radius r and angle t, and the rotation about Y that turns +X along the street there.
export const bendPoint = (b: Bend, r: number, t: number) => ({ x: b.x + b.sx * r * Math.sin(t), z: b.z + b.sz * r * Math.cos(t), ry: Math.atan2(b.sz * Math.sin(t), b.sx * Math.cos(t)) });
// Cuts the arc at radius r into equal pieces of about `step` metres: the middle of each, and their real length.
export function bendPieces(b: Bend, r: number, step: number): { x: number; z: number; ry: number; len: number }[] {
  const arc = (r * Math.PI) / 2;
  const n = Math.max(1, Math.round(arc / step));
  return Array.from({ length: n }, (_, i) => ({ ...bendPoint(b, r, ((i + 0.5) / n) * (Math.PI / 2)), len: arc / n }));
}
export const BEND_KERB_IN = BUILD_LINE - AV_HALF; //  6: kerb radius inside the bend
export const BEND_KERB_OUT = BUILD_LINE + AV_HALF; // 30: outside

// How far a point is from the centre line of the ring: less than AV_HALF is on its asphalt, less than MEDIAN_HALF on
// the median. The centre line is a rectangle with corners rounded by BUILD_LINE. world/puddles.ts has the same in GLSL.
export function ringDistance(x: number, z: number): number {
  const qx = Math.abs(x) - BEND_X;
  const qz = Math.abs(z - AV2_Z / 2) - (AV2_Z / 2 - BUILD_LINE);
  return Math.abs(Math.min(Math.max(qx, qz), 0) + Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - BUILD_LINE);
}

// ---- Heights ---------------------------------------------------------------------------------
export const KERB_H = 0.16; //          sidewalk top above asphalt
export const LOT_Y = 0.14; //           lot ground top; buildings stand here

// ---- Assets: REAL footprints (ground slab stripped), front = +Z in the model --------------------
// w = width along the street, d = depth, h = height. Measured with the ground slab removed (see README.md §6).
export type AssetKey =
  | "money_tower"
  | "tower"
  | "brutalist"
  | "building"
  | "construction"
  | "fastfood"
  | "grocery"
  | "neon_mall"
  | "soviet"
  | "bank"
  | "police";

// `trimBelow`: the ground slab is baked into a real mesh (no Ground_Plane name), so triangles whose
// vertices are all below this local Y are cut at load time.
// `wall`: where the walls really stand near the ground, as metres inside the footprint (steps, canopies and signs
// reach further out). The side walls are `side` in, and start `front` behind the front edge; the back wall is `back` in.
// Measured on the GLBs between 0.6 and 5 m up, both sides alike: the larger number. Only fences use it.
export type Wall = { front: number; side: number; back: number };
export const ASSETS: Record<AssetKey, { file: string; w: number; d: number; h: number; wall: Wall; trimBelow?: number; dropRods?: string }> = {
  money_tower: { file: "cyberpunk_money_tower_v2", w: 29.7, d: 22.3, h: 148, wall: { front: 2.5, side: 0.5, back: 0.4 }, trimBelow: -0.1, dropRods: "SM_MoneyTower_Props" },
  tower: { file: "cyberpunk_tower", w: 31.2, d: 29.7, h: 86.4, wall: { front: 2, side: 1.6, back: 1.1 } },
  brutalist: { file: "cyberpunk_brutalist_tower", w: 17.4, d: 13.1, h: 48.6, wall: { front: 1, side: 0.7, back: 0 } },
  building: { file: "cyberpunk_building_v2", w: 16, d: 14, h: 24.7, wall: { front: 2.5, side: 2.3, back: 2.3 } },
  construction: { file: "building_under_construction", w: 35.6, d: 22, h: 19.7, wall: { front: 9.5, side: 8.3, back: 1.8 } },
  fastfood: { file: "future_fastfood", w: 19.8, d: 14.1, h: 11.9, wall: { front: 2, side: 1, back: 0.6 } },
  grocery: { file: "cyberpunk_grocery_v2", w: 27, d: 17, h: 10, wall: { front: 7, side: 5.6, back: 1.1 } },
  neon_mall: { file: "neon_grocery", w: 49.9, d: 30.6, h: 26, wall: { front: 8, side: 2.4, back: 1.6 } },
  soviet: { file: "soviet_u_block_optimized", w: 85.3, d: 29.8, h: 39.7, wall: { front: 3.5, side: 0.7, back: 2.6 } },
  bank: { file: "cyberpunk_bank_v2", w: 60.4, d: 44.7, h: 56, wall: { front: 5.5, side: 5.3, back: 3 } },
  police: { file: "future_police_station", w: 46.6, d: 25.2, h: 35.1, wall: { front: 4, side: 1.2, back: 1.2 } },
};

// ---- Lot sequences ---------------------------------------------------------------------------
// gap = free metres before the lot (0 = shared wall; 2-3 m = service passage between buildings).
type Seq = { asset: AssetKey; gap: number }[];

// A1 north row: hand-written, listed from the x = 0 street outward to the ring's outer corner.
const NW: Seq = [
  { asset: "money_tower", gap: 0 }, // corner landmark
  { asset: "fastfood", gap: 3 },
  { asset: "bank", gap: 2 },
  { asset: "building", gap: 2 },
  { asset: "tower", gap: 2 },
  { asset: "grocery", gap: 3 },
  { asset: "brutalist", gap: 2 },
  { asset: "soviet", gap: 2 },
  { asset: "building", gap: 3 },
  { asset: "neon_mall", gap: 2 },
  { asset: "fastfood", gap: 2 },
  { asset: "police", gap: 2 },
];
const NE: Seq = [
  { asset: "soviet", gap: 0 },
  { asset: "construction", gap: 3 },
  { asset: "neon_mall", gap: 2 },
  { asset: "brutalist", gap: 2 },
  { asset: "fastfood", gap: 2 },
  { asset: "tower", gap: 2 },
  { asset: "grocery", gap: 2 },
  { asset: "bank", gap: 2 },
  { asset: "building", gap: 2 },
  { asset: "money_tower", gap: 2 },
  { asset: "tower", gap: 3 },
  { asset: "brutalist", gap: 2 },
];

export type Side = "N" | "S" | "E" | "W";

// side = where the lot sits; its front always faces the street it belongs to.
//   N / S: on an avenue, north / south of it (front faces the avenue, front edge on z = line)
//   E / W: on a connector or side avenue, east / west of it (front faces the street, front edge on x = line)
export type Lot = {
  id: string;
  asset: AssetKey;
  side: Side;
  c: number; //    centre along the street (x for N/S, z for E/W)
  line: number; // ABSOLUTE coordinate of the front edge on the perpendicular axis (z for N/S, x for E/W)
  w: number; //    planned width along the street
  d: number; //    depth away from the street
};

export type Rect = { x0: number; x1: number; z0: number; z1: number };

// Ground footprint of a lot: the front edge is on `line`, the depth runs away from the street.
export function footprint(l: Lot): Rect {
  if (l.side === "N") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line - l.d, z1: l.line };
  if (l.side === "S") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line, z1: l.line + l.d };
  if (l.side === "E") return { x0: l.line, x1: l.line + l.d, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
  return { x0: l.line - l.d, x1: l.line, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
}

// ---- Junctions -------------------------------------------------------------------------------
// Every connector meets A1 from the south and A2 from the north. The x = NORTH_STUB_X street also crosses A1
// and carries on north, so there it is a four-way crossing. Everywhere else it is a T-junction.
export type Junction = { avenue: "A1" | "A2"; z: number; x: number; north: boolean; south: boolean }; // north/south: which sides open
export const JUNCTIONS: Junction[] = [
  ...CONNECTOR_X.map((x): Junction => ({ avenue: "A1", z: 0, x, north: x === NORTH_STUB_X, south: true })),
  ...CONNECTOR_X.map((x): Junction => ({ avenue: "A2", z: AV2_Z, x, north: true, south: false })),
];

// x intervals of an avenue's length that stay clear of its junctions by `half` metres (measured from the connector axis).
// side "N" / "S" only counts junctions open on that side; "any" counts all of them. By default it stops at the bends.
export function avenueSpans(z: number, side: "N" | "S" | "any", half: number, from = -BEND_X, to = BEND_X): [number, number][] {
  const xs = JUNCTIONS.filter((j) => j.z === z && (side === "any" || (side === "N" ? j.north : j.south)))
    .map((j) => j.x)
    .sort((a, b) => a - b);
  const out: [number, number][] = [];
  let start = from;
  for (const x of xs) {
    if (x - half > start) out.push([start, x - half]);
    start = x + half;
  }
  if (to > start) out.push([start, to]);
  return out;
}
export const nearJunction = (z: number, x: number, r: number) => JUNCTIONS.some((j) => j.z === z && Math.abs(x - j.x) < r);

// ---- Lot generation --------------------------------------------------------------------------
// A "run" is a stretch of building line with its lots; fences later close whatever it leaves open.
type Run = {
  axis: "x" | "z"; // direction the run extends in
  line: number; //    absolute coordinate of the building line
  out: -1 | 1; //     side of the line the lots stand on (fences go there too)
  a0: number; //      run extent along its axis
  a1: number;
  lots: Lot[];
};
const RUNS: Run[] = [];

// A1 north row, as before: each side runs outward from the x = 0 street.
function northRun(seq: Seq, dir: -1 | 1, tag: string): Lot[] {
  const out: Lot[] = [];
  let cursor = CROSS_LINE;
  seq.forEach((s, i) => {
    cursor += s.gap;
    const { w, d } = ASSETS[s.asset];
    out.push({ id: `${tag}${i + 1}`, asset: s.asset, side: "N", c: dir * (cursor + w / 2), line: -BUILD_LINE, w, d });
    cursor += w;
  });
  return out;
}

// All 11 assets in a fixed order; each run starts at a different place in it so rows differ.
const ORDER: AssetKey[] = ["police", "tower", "brutalist", "building", "fastfood", "grocery", "construction", "money_tower", "neon_mall", "soviet", "bank"];
const GAPS = [2, 3, 2, 2, 3, 2];
const LAPS = 3; // times through the list: enough for the longest run, and for something small to fit into the room left at its end
function pool(offset: number): Seq {
  return Array.from({ length: ORDER.length * LAPS }, (_, i) => ({
    asset: ORDER[(offset + i + 5 * Math.floor(i / ORDER.length)) % ORDER.length],
    gap: GAPS[i % GAPS.length],
  }));
}

// Fills a0..a1 outward from one end (dir 1: from a0, dir -1: from a1) with the next assets of the pool that
// still fit (gap + width). Assets that do not fit are skipped; leftover room is closed by fences.
function fillRun(tag: string, side: Side, line: number, a0: number, a1: number, dir: -1 | 1, seq: Seq): Lot[] {
  const out: Lot[] = [];
  let used = 0;
  for (const s of seq) {
    const { w, d } = ASSETS[s.asset];
    const gap = out.length ? s.gap : 0;
    if (used + gap + w > a1 - a0) continue;
    used += gap;
    const c = dir > 0 ? a0 + used + w / 2 : a1 - used - w / 2;
    used += w;
    out.push({ id: `${tag}-${out.length + 1}`, asset: s.asset, side, c, line, w, d });
  }
  return out;
}

// How far from x = 0 a building row of an avenue goes: the rows outside the ring reach its outer corners.
const rowEnd = (z: number, side: "N" | "S") => (side === (z === 0 ? "N" : "S") ? RING_OUT_X : BEND_X);

// Building rows along an avenue, cut into segments at the junctions that open on that side.
let poolCount = 0;
function avenueRow(avenue: string, z: number, side: "N" | "S") {
  const line = side === "N" ? z - BUILD_LINE : z + BUILD_LINE;
  avenueSpans(z, side, CROSS_LINE, -rowEnd(z, side), rowEnd(z, side)).forEach(([x0, x1], i) => {
    const lots = fillRun(`${avenue}${side}${i}`, side, line, x0, x1, x0 >= 0 ? 1 : -1, pool((poolCount++ * 3 + 1) % ORDER.length));
    RUNS.push({ axis: "x", line, out: side === "N" ? -1 : 1, a0: x0, a1: x1, lots });
  });
}

// A1 north: NW / NE (junction only at x = NORTH_STUB_X, so there is a west and an east run).
{
  const [west, east] = avenueSpans(0, "N", CROSS_LINE, -rowEnd(0, "N"), rowEnd(0, "N"));
  RUNS.push({ axis: "x", line: -BUILD_LINE, out: -1, a0: west[0], a1: west[1], lots: northRun(NW, -1, "NW") });
  RUNS.push({ axis: "x", line: -BUILD_LINE, out: -1, a0: east[0], a1: east[1], lots: northRun(NE, 1, "NE") });
}
avenueRow("A1", 0, "S");
avenueRow("A2", AV2_Z, "N");
avenueRow("A2", AV2_Z, "S");
// The outer side of the side avenues, from corner to corner of the ring. It closes the view at the end of A1 and A2.
([-1, 1] as const).forEach((s, i) => {
  const a0 = -BUILD_LINE;
  const a1 = AV2_Z + BUILD_LINE;
  RUNS.push({ axis: "z", line: s * RING_OUT_X, out: s, a0, a1, lots: fillRun(`S${i}O-`, s > 0 ? "E" : "W", s * RING_OUT_X, a0, a1, 1, pool(i * 5 + 2)) });
});

const AVENUE_LOTS: Lot[] = RUNS.flatMap((r) => r.lots);

// ---- Connectors (and the north stub) ---------------------------------------------------------
// Low buildings along both sides, facing the street, starting beyond the avenue corner lots.
const GAP_Z = 2; //  free metres between a connector lot and an avenue lot next to it
function crossRun(tag: string, side: "E" | "W", line: number, end: -1 | 1, seq: Seq, limit: number): Lot[] {
  const out: Lot[] = [];
  const dir = side === "E" ? 1 : -1;
  let cursor = BUILD_LINE; // distance from A1's axis along z, towards `end`
  for (const s of seq) {
    const { w, d } = ASSETS[s.asset];
    let at = cursor + (out.length ? s.gap : 0);
    // x extent of this lot: from the building line out to line + d. Push it past any avenue lot it would hit.
    const x0 = Math.min(line, line + dir * d);
    const x1 = Math.max(line, line + dir * d);
    for (let again = true; again; ) {
      again = false;
      for (const a of AVENUE_LOTS) {
        const f = footprint(a);
        if (f.x1 < x0 - GAP_Z || f.x0 > x1 + GAP_Z) continue;
        const [n0, n1] = end > 0 ? [f.z0, f.z1] : [-f.z1, -f.z0]; // the avenue lot's extent, as distance towards `end`
        if (at < n1 + GAP_Z && at + w > n0 - GAP_Z) {
          at = n1 + GAP_Z;
          again = true;
        }
      }
    }
    if (at + w > limit) continue; // does not fit before the far avenue (or dead end): dropped, fences close the gap
    out.push({ id: `${tag}${out.length + 1}`, asset: s.asset, side, c: end * (at + w / 2), line, w, d });
    cursor = at + w;
  }
  return out;
}

// Connector lots draw from the small assets only (rotated per run); the stub keeps its hand-written sequences.
const SMALL: AssetKey[] = ["building", "fastfood", "brutalist", "grocery", "tower", "construction"];
function smallPool(offset: number): Seq {
  return Array.from({ length: SMALL.length * 2 }, (_, i) => ({ asset: SMALL[(offset + i) % SMALL.length], gap: GAPS[i % GAPS.length] }));
}
CONNECTOR_X.forEach((xc, ci) => {
  (["W", "E"] as const).forEach((side, si) => {
    const dir = side === "E" ? 1 : -1;
    const line = xc + dir * CROSS_LINE;
    const lots = crossRun(`C${ci}${side}-`, side, line, 1, smallPool(ci * 2 + si), AV2_Z - BUILD_LINE);
    RUNS.push({ axis: "z", line, out: dir, a0: BUILD_LINE, a1: AV2_Z - BUILD_LINE, lots });
  });
});

// The inner side of the side avenues: the flanks of the corner lots of A1 and A2, and small buildings between them.
([-1, 1] as const).forEach((s, i) => {
  const line = s * BEND_X;
  const lots = crossRun(`S${i}I-`, s > 0 ? "W" : "E", line, 1, smallPool(i * 3 + 1), AV2_Z - BUILD_LINE);
  RUNS.push({ axis: "z", line, out: s > 0 ? -1 : 1, a0: BUILD_LINE, a1: AV2_Z - BUILD_LINE, lots });
});

const STUB_SEQ: Record<string, { side: "E" | "W"; seq: Seq }> = {
  CNW: {
    side: "W",
    seq: [
      { asset: "building", gap: 0 },
      { asset: "fastfood", gap: 2 },
      { asset: "brutalist", gap: 2 },
      { asset: "grocery", gap: 2 },
    ],
  },
  CNE: {
    side: "E",
    seq: [
      { asset: "brutalist", gap: 0 },
      { asset: "building", gap: 2 },
      { asset: "construction", gap: 2 },
    ],
  },
};
for (const [tag, v] of Object.entries(STUB_SEQ)) {
  const dir = v.side === "E" ? 1 : -1;
  const line = NORTH_STUB_X + dir * CROSS_LINE;
  RUNS.push({
    axis: "z",
    line,
    out: dir,
    a0: -CROSS_END,
    a1: -BUILD_LINE,
    lots: crossRun(tag, v.side, line, -1, v.seq, CROSS_END),
  });
}

// One wide building closes the north dead end. Front faces the street. (The south arm now ends at A2.)
const END_LOTS: Lot[] = [
  { id: "ENDN", asset: "soviet", side: "N", c: NORTH_STUB_X, line: -CROSS_END, w: ASSETS.soviet.w, d: ASSETS.soviet.d },
];

export const LOTS: Lot[] = [...RUNS.flatMap((r) => r.lots), ...END_LOTS];

// ---- Roads -----------------------------------------------------------------------------------
// Flat rectangles shared by the street geometry, the neon and the tests. Asphalt is at y = 0; sidewalk strips
// (KERB_H high) never overlap each other; lot ground (LOT_Y) fills the blocks behind the building lines.
// At a bend the asphalt fills the whole square corner and the round kerbs stand on it (see BENDS).
const avenueRect = (z: number): Rect => ({ x0: -SIDE_X - AV_HALF, x1: SIDE_X + AV_HALF, z0: z - AV_HALF, z1: z + AV_HALF });
const connectorRect = (x: number, z0: number, z1: number): Rect => ({ x0: x - CROSS_HALF, x1: x + CROSS_HALF, z0, z1 });

export const AVENUE_ASPHALT: Rect[] = [
  ...AVENUES.map((a) => avenueRect(a.z)),
  ...[-SIDE_X, SIDE_X].map((x): Rect => ({ x0: x - AV_HALF, x1: x + AV_HALF, z0: AV_HALF, z1: AV2_Z - AV_HALF })),
  // the small square inside each bend, between the two kerb lines and the building lines
  ...BENDS.map((b): Rect => ({
    x0: Math.min(b.x, b.x + b.sx * BEND_KERB_IN),
    x1: Math.max(b.x, b.x + b.sx * BEND_KERB_IN),
    z0: Math.min(b.z, b.z + b.sz * BEND_KERB_IN),
    z1: Math.max(b.z, b.z + b.sz * BEND_KERB_IN),
  })),
];
export const CONNECTOR_ASPHALT: Rect[] = [
  ...CONNECTOR_X.map((x) => connectorRect(x, CONNECTOR_Z0, CONNECTOR_Z1)),
  connectorRect(NORTH_STUB_X, -CROSS_LEN, -AV_HALF), // north stub, closed by ENDN
];
export const ASPHALT: Rect[] = [...AVENUE_ASPHALT, ...CONNECTOR_ASPHALT];

export const SIDEWALKS: Rect[] = [];
for (const a of AVENUES) {
  // along each avenue kerb, interrupted where a connector opens on that side
  for (const side of ["N", "S"] as const) {
    const z0 = side === "N" ? a.z - BUILD_LINE : a.z + AV_HALF;
    for (const [x0, x1] of avenueSpans(a.z, side, CROSS_HALF, -rowEnd(a.z, side), rowEnd(a.z, side))) SIDEWALKS.push({ x0, x1, z0, z1: z0 + SIDEWALK_W });
  }
}
for (const s of [-1, 1]) {
  // side avenues: the outer one between the sidewalks of A1 and A2, the inner one between the bends
  const outer = s * (SIDE_X + AV_HALF);
  const inner = s * BEND_X;
  SIDEWALKS.push({ x0: Math.min(outer, outer + s * SIDEWALK_W), x1: Math.max(outer, outer + s * SIDEWALK_W), z0: -AV_HALF, z1: AV2_Z + AV_HALF });
  SIDEWALKS.push({ x0: Math.min(inner, inner + s * SIDEWALK_W), x1: Math.max(inner, inner + s * SIDEWALK_W), z0: BUILD_LINE, z1: AV2_Z - BUILD_LINE });
}
for (const xc of CONNECTOR_X) {
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? xc + CROSS_HALF : xc - CROSS_LINE;
    SIDEWALKS.push({ x0, x1: x0 + CROSS_SIDEWALK_W, z0: BUILD_LINE, z1: AV2_Z - BUILD_LINE });
  }
}
for (const s of [-1, 1]) {
  const x0 = s > 0 ? NORTH_STUB_X + CROSS_HALF : NORTH_STUB_X - CROSS_LINE;
  SIDEWALKS.push({ x0, x1: x0 + CROSS_SIDEWALK_W, z0: -CROSS_LEN, z1: -BUILD_LINE });
}
SIDEWALKS.push({ x0: NORTH_STUB_X - CROSS_LINE, x1: NORTH_STUB_X + CROSS_LINE, z0: -CROSS_END, z1: -CROSS_LEN }); // dead-end strip

// Median strips: the whole ring, stopping 12 m before every junction kerb. These are the straight parts; the bends
// have theirs too (street.ts).
export const MEDIANS: Rect[] = [
  ...AVENUES.flatMap((a) => avenueSpans(a.z, "any", CROSS_HALF + 12).map(([x0, x1]) => ({ x0, x1, z0: a.z - MEDIAN_HALF, z1: a.z + MEDIAN_HALF }))),
  ...[-SIDE_X, SIDE_X].map((x) => ({ x0: x - MEDIAN_HALF, x1: x + MEDIAN_HALF, z0: BUILD_LINE, z1: AV2_Z - BUILD_LINE })),
];

// Is this point KERB_H above the asphalt (on a sidewalk or a median)?
export function onKerb(x: number, z: number): boolean {
  const inBend = BENDS.some((b) => (x - b.x) * b.sx > 0 && (z - b.z) * b.sz > 0 && Math.abs(x) < SIDE_X + AV_HALF && Math.abs(z - AV2_Z / 2) < AV2_Z / 2 + AV_HALF);
  if (inBend) {
    const d = ringDistance(x, z);
    return d < MEDIAN_HALF || d > AV_HALF;
  }
  return SIDEWALKS.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) || MEDIANS.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}

export const LOT_GROUNDS: Rect[] = [
  // north of A1: both sides of the stub, plus the strip behind the dead-end building
  ...avenueSpans(0, "N", CROSS_LINE, -PAVED_X, PAVED_X).map(([x0, x1]) => ({ x0, x1, z0: PAVED_NORTH_Z, z1: -BUILD_LINE })),
  { x0: NORTH_STUB_X - CROSS_LINE, x1: NORTH_STUB_X + CROSS_LINE, z0: PAVED_NORTH_Z, z1: -CROSS_END },
  // blocks between the avenues
  ...avenueSpans(0, "S", CROSS_LINE).map(([x0, x1]) => ({ x0, x1, z0: BUILD_LINE, z1: AV2_Z - BUILD_LINE })),
  // south of A2
  { x0: -PAVED_X, x1: PAVED_X, z0: AV2_Z + BUILD_LINE, z1: PAVED_SOUTH_Z },
  // outside the side avenues
  { x0: -PAVED_X, x1: -RING_OUT_X, z0: -BUILD_LINE, z1: AV2_Z + BUILD_LINE },
  { x0: RING_OUT_X, x1: PAVED_X, z0: -BUILD_LINE, z1: AV2_Z + BUILD_LINE },
];

// The road a point is nearest to, with that road's extent along its axis (for spawning and AI). Avenues first,
// then side avenues and connectors; ties (inside a crossing) go to the first. axis "x": road runs along X, centre is its z.
export type Road = { axis: "x" | "z"; centre: number; min: number; max: number; half: number };
export const ROADS: Road[] = [
  ...AVENUES.map((a): Road => ({ axis: "x", centre: a.z, min: -SIDE_X, max: SIDE_X, half: AV_HALF })),
  ...[-SIDE_X, SIDE_X].map((x): Road => ({ axis: "z", centre: x, min: CONNECTOR_Z0, max: CONNECTOR_Z1, half: AV_HALF })),
  ...CONNECTOR_X.map((x): Road => ({ axis: "z", centre: x, min: CONNECTOR_Z0, max: CONNECTOR_Z1, half: CROSS_HALF })),
  { axis: "z", centre: NORTH_STUB_X, min: -CROSS_LEN, max: -AV_HALF, half: CROSS_HALF },
];
export function nearestRoad(x: number, z: number): { axis: "x" | "z"; centre: number; min: number; max: number } {
  let best = ROADS[0];
  let bestD = Infinity;
  for (const r of ROADS) {
    const along = r.axis === "x" ? x : z;
    const across = r.axis === "x" ? z : x;
    const d = Math.hypot(Math.max(r.min - along, 0, along - r.max), Math.max(Math.abs(across - r.centre) - r.half, 0));
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return { axis: best.axis, centre: best.centre, min: best.min, max: best.max };
}

// ---- Fences closing the gaps ----------------------------------------------------------------
// The 2-3 m service passages between buildings (and the open stretches at the ends of each run) would let
// the player walk onto the bare lot ground behind. Each gap gets a solid fence on the building line, so the
// first row of buildings plus fences seals the streets off from the back. Nothing else keeps him in (plan.test.ts
// checks that it is tight).
//
// A fence between two buildings is not drawn on the line, where it would be a lone pillar: the walls beside it stand
// further back and further apart than the footprints (`Wall`). It is drawn as a block that starts where both have a
// wall, reaches into them, and is deep enough to look like masonry when one of them falls.
export const FENCE_T = 0.6;
export const FENCE_H = 7;
export const FENCE_DEPTH = 7; //  of a block between two buildings
const FENCE_BITE = 0.3; //        how far a block goes into the walls beside it
const CORNER_GAP = 2; //          a wider gap at a corner of the ring is a plain wall on the line
export type FenceBox = { x: number; z: number; sx: number; sz: number }; // centre and full size, footprint only
export type Fence = FenceBox & { drawn: FenceBox[] }; // the box itself is what stops people and cars

function buildFences(): Fence[] {
  const out: Fence[] = [];
  const MIN = 0.05;
  type Body = { a0: number; a1: number; front: number; inset: number }; // extent along the run, and its walls seen from it
  for (const r of RUNS) {
    const box = (from: number, to: number, near: number, deep: number): FenceBox => {
      const mid = (from + to) / 2;
      const off = r.line + r.out * (near + deep / 2); // on the lot side of the building line
      return r.axis === "x" ? { x: mid, z: off, sx: to - from, sz: deep } : { x: off, z: mid, sx: deep, sz: to - from };
    };
    // What stands along the line: the run's own lots, and corner lots of an avenue, which show their side here.
    const inside = r.line + (r.out * FENCE_T) / 2;
    const bodies = LOTS.flatMap((l): Body[] => {
      const f = footprint(l);
      const [n0, n1, a0, a1] = r.axis === "x" ? [f.z0, f.z1, f.x0, f.x1] : [f.x0, f.x1, f.z0, f.z1];
      if (inside < n0 || inside > n1 || a1 <= r.a0 || a0 >= r.a1) return [];
      const wall = ASSETS[l.asset].wall;
      return [{ a0, a1, ...(r.lots.includes(l) ? { front: wall.front, inset: wall.side } : { front: wall.side + FENCE_BITE, inset: wall.back }) }];
    }).sort((a, b) => a.a0 - b.a0);
    const between = (from: number, to: number, before: Body, after: Body) =>
      box(from - before.inset - FENCE_BITE, to + after.inset + FENCE_BITE, Math.max(before.front, after.front), FENCE_DEPTH);
    const seg = (from: number, to: number, drawn: FenceBox[] | null) => {
      if (to - from <= MIN) return;
      const line = box(from, to, 0, FENCE_T);
      out.push({ ...line, drawn: drawn ?? [line] });
    };
    // The gap at an inner corner of the ring, where the first lot of the next street stands round the corner and
    // shows its side: an L, one arm behind the front of each of the two. `end` is the end of the run, `dir` points out of it.
    const corner = (end: number, dir: -1 | 1, edge: number, own?: Body): FenceBox[] | null => {
      const [n, a] = [r.line - r.out * MIN, end + dir * MIN];
      const [x, z] = r.axis === "x" ? [a, n] : [n, a];
      const other = LOTS.find((l) => {
        const f = footprint(l);
        return x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1;
      });
      if (!other || !own || Math.abs(end - edge) > CORNER_GAP) return null;
      const wall = ASSETS[other.asset].wall;
      const side = wall.side + FENCE_BITE;
      const front = end + dir * wall.front; // of the building round the corner
      const arm = (p: number, q: number, near: number, deep: number) => box(Math.min(p, q), Math.max(p, q), near, deep);
      return [
        arm(front + dir * FENCE_BITE, edge - dir * (own.inset + FENCE_BITE), own.front, FENCE_DEPTH),
        arm(front + dir * FENCE_DEPTH, front, -side, side + own.front + FENCE_BITE),
      ];
    };
    let cursor = r.a0;
    let last: Body | undefined;
    for (const b of bodies) {
      seg(cursor, b.a0, last ? [between(cursor, b.a0, last, b)] : corner(r.a0, -1, b.a0, b));
      cursor = Math.max(cursor, b.a1);
      last = b;
    }
    seg(cursor, r.a1, corner(r.a1, 1, cursor, last));
  }
  return out;
}
export const FENCES: Fence[] = buildFences();

// ---- Camera presets --------------------------------------------------------------------------
export type ViewName = "aerial" | "street" | "avenue2" | "intersection" | "cross" | "bend" | "top";
export const VIEWS: Record<
  ViewName,
  { pos: [number, number, number]; target: [number, number, number]; fog: number }
> = {
  aerial: { pos: [-520, 190, 300], target: [0, 20, 70], fog: 0.001 },
  street: { pos: [-70, 1.7, 15.5], target: [60, 9, -6], fog: 0.0042 }, // eye height 1.70 m, A1 south sidewalk
  avenue2: { pos: [-70, 1.7, AV2_Z + 15.5], target: [60, 9, AV2_Z - 6], fog: 0.0042 }, // same, on A2
  intersection: { pos: [3, 22, 70], target: [0, 16, -10], fog: 0.0035 },
  cross: { pos: [0, 1.7, 24], target: [0, 10, AV2_Z - 10], fog: 0.0045 }, // down the x = 0 connector towards A2
  bend: { pos: [370, 30, 0], target: [450, 0, 30], fog: 0.0035 }, // A1 turning into the east side avenue
  top: { pos: [0, 560, 15.01], target: [0, 0, 15], fog: 0.0004 },
};
