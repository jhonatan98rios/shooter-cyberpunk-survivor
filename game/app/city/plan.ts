// Design of the avenue, before any 3D object is placed.
// Units: metres, Y up. The avenue runs along X, centred on z = 0. The cross street runs along Z at x = 0.
// North side = z < 0, south side = z > 0. Every building FRONT faces the avenue.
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
export const AVENUE_HALF_LEN = 440; //  road runs to ±440 (fog hides the end)
export const LOT_GROUND_DEPTH = 220; // paved lot ground behind the buildings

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
export const ASSETS: Record<AssetKey, { file: string; w: number; d: number; h: number; trimBelow?: number }> = {
  money_tower: { file: "cyberpunk_money_tower_v2", w: 29.7, d: 22.3, h: 148, trimBelow: -0.1 },
  tower: { file: "cyberpunk_tower", w: 31.2, d: 29.7, h: 86.4 },
  brutalist: { file: "cyberpunk_brutalist_tower", w: 17.4, d: 13.1, h: 48.6 },
  building: { file: "cyberpunk_building_v2", w: 16, d: 14, h: 24.7 },
  construction: { file: "building_under_construction", w: 35.6, d: 22, h: 19.7 },
  fastfood: { file: "future_fastfood", w: 19.8, d: 14.1, h: 11.9 },
  grocery: { file: "cyberpunk_grocery_v2", w: 27, d: 17, h: 10 },
  neon_mall: { file: "neon_grocery", w: 49.9, d: 30.6, h: 26 },
  soviet: { file: "soviet_u_block_optimized", w: 85.3, d: 29.8, h: 39.7 },
  bank: { file: "cyberpunk_bank_v2", w: 60.4, d: 44.7, h: 56 },
  police: { file: "future_police_station", w: 46.6, d: 25.2, h: 35.1 },
};

// ---- Lot sequences ---------------------------------------------------------------------------
// Each quadrant is listed from the cross street outward. gap = free metres before the lot
// (0 = shared wall; 2-3 m = service passage between buildings).
type Seq = { asset: AssetKey; gap: number }[];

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
];
const SW: Seq = [
  { asset: "police", gap: 0 },
  { asset: "tower", gap: 3 },
  { asset: "brutalist", gap: 2 },
  { asset: "building", gap: 2 },
  { asset: "fastfood", gap: 2 },
  { asset: "grocery", gap: 2 },
  { asset: "construction", gap: 2 },
  { asset: "money_tower", gap: 2 },
  { asset: "neon_mall", gap: 3 },
  { asset: "building", gap: 2 },
  { asset: "brutalist", gap: 2 },
  { asset: "bank", gap: 2 },
];
const SE: Seq = [
  { asset: "money_tower", gap: 0 }, // diagonal to NW landmark
  { asset: "grocery", gap: 3 },
  { asset: "building", gap: 2 },
  { asset: "construction", gap: 2 },
  { asset: "fastfood", gap: 2 },
  { asset: "tower", gap: 2 },
  { asset: "brutalist", gap: 2 },
  { asset: "police", gap: 2 },
  { asset: "soviet", gap: 2 },
  { asset: "fastfood", gap: 2 },
  { asset: "construction", gap: 2 },
  { asset: "brutalist", gap: 2 },
];

export type Side = "N" | "S" | "E" | "W";

// side = where the lot sits; its front always faces the street it belongs to.
//   N / S: on the avenue, z < 0 / z > 0 (front faces the avenue, front edge on z = ±line)
//   E / W: on the cross street, x > 0 / x < 0 (front faces the cross street, front edge on x = ±line)
export type Lot = {
  id: string;
  asset: AssetKey;
  side: Side;
  c: number; //    centre along the street (x for N/S, z for E/W)
  line: number; // signed coordinate of the front edge on the perpendicular axis
  w: number; //    planned width along the street
  d: number; //    depth away from the street
};

function run(seq: Seq, side: "N" | "S", dir: -1 | 1, tag: string): Lot[] {
  const out: Lot[] = [];
  let cursor = CROSS_LINE;
  seq.forEach((s, i) => {
    cursor += s.gap;
    const { w, d } = ASSETS[s.asset];
    out.push({
      id: `${tag}${i + 1}`,
      asset: s.asset,
      side,
      c: dir * (cursor + w / 2),
      line: side === "N" ? -BUILD_LINE : BUILD_LINE,
      w,
      d,
    });
    cursor += w;
  });
  return out;
}

const AVENUE_LOTS: Lot[] = [
  ...run(NW, "N", -1, "NW"),
  ...run(NE, "N", 1, "NE"),
  ...run(SW, "S", -1, "SW"),
  ...run(SE, "S", 1, "SE"),
];

// ---- Cross street (dead ends) ----------------------------------------------------------------
// Low buildings (shallow depth) along both sides, facing the cross street, starting beyond the
// avenue corner lots. A wide building closes each end, so the street leads nowhere.
const GAP_Z = 2; //        free metres between a cross-street lot and an avenue lot behind it
const CROSS_SEQ: Record<string, { side: "E" | "W"; end: -1 | 1; seq: Seq }> = {
  CNW: {
    side: "W",
    end: -1,
    seq: [
      { asset: "building", gap: 0 },
      { asset: "fastfood", gap: 2 },
      { asset: "brutalist", gap: 2 },
      { asset: "grocery", gap: 2 },
    ],
  },
  CNE: {
    side: "E",
    end: -1,
    seq: [
      { asset: "brutalist", gap: 0 },
      { asset: "building", gap: 2 },
      { asset: "construction", gap: 2 },
    ],
  },
  CSW: {
    side: "W",
    end: 1,
    seq: [
      { asset: "fastfood", gap: 0 },
      { asset: "building", gap: 2 },
      { asset: "brutalist", gap: 2 },
      { asset: "grocery", gap: 2 },
    ],
  },
  CSE: {
    side: "E",
    end: 1,
    seq: [
      { asset: "building", gap: 0 },
      { asset: "tower", gap: 2 },
      { asset: "fastfood", gap: 2 },
    ],
  },
};

function crossRun(tag: string, side: "E" | "W", end: -1 | 1, seq: Seq): Lot[] {
  const out: Lot[] = [];
  const dir = side === "E" ? 1 : -1;
  let cursor = BUILD_LINE; // distance from the avenue axis along z
  seq.forEach((s, i) => {
    const { w, d } = ASSETS[s.asset];
    cursor += s.gap;
    // x extent of this lot: from CROSS_LINE out to CROSS_LINE + d. Push it past any avenue lot it would hit.
    const x0 = Math.min(dir * CROSS_LINE, dir * (CROSS_LINE + d));
    const x1 = Math.max(dir * CROSS_LINE, dir * (CROSS_LINE + d));
    for (let again = true; again; ) {
      again = false;
      for (const a of AVENUE_LOTS) {
        if (Math.sign(a.line) !== end) continue;
        const ax0 = a.c - a.w / 2;
        const ax1 = a.c + a.w / 2;
        if (ax1 < x0 - GAP_Z || ax0 > x1 + GAP_Z) continue;
        const behind = BUILD_LINE + a.d + GAP_Z;
        if (cursor < behind && cursor + w > BUILD_LINE) {
          cursor = behind;
          again = true;
        }
      }
    }
    out.push({
      id: `${tag}${i + 1}`,
      asset: s.asset,
      side,
      c: end * (cursor + w / 2),
      line: dir * CROSS_LINE,
      w,
      d,
    });
    cursor += w;
  });
  return out;
}

// One wide building closes each dead end. Front faces the cross street.
const END_LOTS: Lot[] = [
  { id: "ENDN", asset: "soviet", side: "N", c: 0, line: -CROSS_END, w: ASSETS.soviet.w, d: ASSETS.soviet.d },
  { id: "ENDS", asset: "bank", side: "S", c: 0, line: CROSS_END, w: ASSETS.bank.w, d: ASSETS.bank.d },
];

export const LOTS: Lot[] = [
  ...AVENUE_LOTS,
  ...Object.entries(CROSS_SEQ).flatMap(([tag, v]) => crossRun(tag, v.side, v.end, v.seq)),
  ...END_LOTS,
];

export const PLAY_HALF_X = 425; //   the avenue is walled off here (the road itself runs to AVENUE_HALF_LEN)

// ---- Fences closing the gaps ----------------------------------------------------------------
// The 2-3 m service passages between buildings (and the open stretches at the ends of each run)
// would let the player walk onto the bare lot ground behind. Each gap gets a solid fence on the
// building line, so the first row of buildings plus fences seals the street off from the back.
export const FENCE_T = 0.6;
export const FENCE_H = 7;
export type Fence = { x: number; z: number; sx: number; sz: number }; // centre and full size, footprint only

function buildFences(): Fence[] {
  const out: Fence[] = [];
  const MIN = 0.05;
  // avenue: per side and per direction away from the cross street
  for (const side of ["N", "S"] as const) {
    for (const dir of [-1, 1] as const) {
      const lots = LOTS.filter((l) => l.side === side && !l.id.startsWith("END") && Math.sign(l.c) === dir).sort(
        (a, b) => Math.abs(a.c) - Math.abs(b.c),
      );
      const zc = side === "N" ? -BUILD_LINE - FENCE_T / 2 : BUILD_LINE + FENCE_T / 2;
      let cursor = CROSS_LINE;
      const seg = (from: number, to: number) => {
        if (to - from > MIN) out.push({ x: (dir * (from + to)) / 2, z: zc, sx: to - from, sz: FENCE_T });
      };
      for (const l of lots) {
        seg(cursor, Math.abs(l.c) - l.w / 2);
        cursor = Math.abs(l.c) + l.w / 2;
      }
      seg(cursor, PLAY_HALF_X);
    }
  }
  // cross street: per side and per end
  for (const side of ["E", "W"] as const) {
    for (const end of [-1, 1] as const) {
      const lots = LOTS.filter((l) => l.side === side && Math.sign(l.c) === end).sort(
        (a, b) => Math.abs(a.c) - Math.abs(b.c),
      );
      const xc = (side === "E" ? 1 : -1) * (CROSS_LINE + FENCE_T / 2);
      let cursor = BUILD_LINE;
      const seg = (from: number, to: number) => {
        if (to - from > MIN) out.push({ x: xc, z: (end * (from + to)) / 2, sx: FENCE_T, sz: to - from });
      };
      for (const l of lots) {
        seg(cursor, Math.abs(l.c) - l.w / 2);
        cursor = Math.abs(l.c) + l.w / 2;
      }
      seg(cursor, CROSS_END);
    }
  }
  return out;
}
export const FENCES: Fence[] = buildFences();

// ---- Invisible walls -------------------------------------------------------------------------
// Axis-aligned boxes that keep the player in the central region. No physics yet: the game will turn
// each into a fixed Rapier cuboid. The /city page can draw them for debugging.
export const WALL_H = 80;
export const WALL_T = 2;
export type Wall = { x: number; z: number; sx: number; sz: number }; // centre and full size, footprint only
export const WALLS: Wall[] = [
  { x: -PLAY_HALF_X - WALL_T / 2, z: 0, sx: WALL_T, sz: 2 * LOT_GROUND_DEPTH }, // west end of the avenue
  { x: PLAY_HALF_X + WALL_T / 2, z: 0, sx: WALL_T, sz: 2 * LOT_GROUND_DEPTH }, //  east end
  { x: 0, z: -LOT_GROUND_DEPTH - WALL_T / 2, sx: 2 * PLAY_HALF_X, sz: WALL_T }, //  north edge behind the lots
  { x: 0, z: LOT_GROUND_DEPTH + WALL_T / 2, sx: 2 * PLAY_HALF_X, sz: WALL_T }, //   south edge
];

// ---- Camera presets --------------------------------------------------------------------------
export type ViewName = "aerial" | "street" | "intersection" | "cross" | "top";
export const VIEWS: Record<
  ViewName,
  { pos: [number, number, number]; target: [number, number, number]; fog: number }
> = {
  aerial: { pos: [-500, 150, 60], target: [0, 20, -5], fog: 0.0011 },
  street: { pos: [-70, 1.7, 15.5], target: [60, 9, -6], fog: 0.0042 }, // eye height 1.70 m, south sidewalk
  intersection: { pos: [3, 22, 70], target: [0, 16, -10], fog: 0.0035 },
  cross: { pos: [0, 1.7, 24], target: [0, 10, 140], fog: 0.0045 }, // down the south dead end
  top: { pos: [0, 330, 0.01], target: [0, 0, 0], fog: 0.0004 },
};
