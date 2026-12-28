// Heights of the ground, street dressing and light pools, for every map. The layout of a map (lots, widths, views) is in maps/.

export const KERB_H = 0.16; // m, sidewalk top above asphalt
export const LOT_Y = 0.14; //  m, lot ground top; buildings stand here

export const STREET_COLORS = {
  asphalt: 0x2b2e38,
  asphaltRoughness: 0.92, // was 0.32 + metalness 0.25: far too shiny for dry road
  sidewalk: 0x8a8f9c,
  lot: 0x3a3d48,
  white: 0xe9e9f0,
  yellow: 0xe0b040,
  pole: 0x262a33,
  lampHead: 0xffc27a,
  green: 0x30ff8a,
  red: 0xff3340,
  fence: 0x30343f,
} as const;

// Slabs on the sidewalks and medians (world/pavement.ts). Shades: 0 = nothing, 1 = black.
export const PAVEMENT = {
  slab: 2, // m, side of a slab: the 6 m sidewalks are three wide
  slabs: 4, // a side, until the pattern repeats
  tones: [1, 0.96, 0.92, 0.88], // close together: a slab must not read as something lying on the ground
  joint: { width: 0.025, shade: 0.4 }, // m
  cracked: [6], // slabs with a crack, 0-15. Few: a mark that stands out shows the repeat
  crack: { width: 0.015, shade: 0.4 }, // m
  stained: [1, 11],
  stain: { radius: 0.32, shade: 0.06 }, // m
  anisotropy: 4,
  seed: 4127,
};

export const LAMP = {
  poleHeight: 9, // m
  spacing: 32, // m along the avenue
  stagger: 16, // m: the two sides are offset by this
  range: 416, // m from the crossing, each way
  sideStart: 14, // m: first lamp along a side avenue, from the end of the bend
  junctionClear: 22, // m kept free of lamps at the crossing
  crossStart: 48, // m: first lamp along the cross street
  crossEndMargin: 8, // m kept from the dead end
  groundGlow: { size: 20, color: 0xffa860, opacity: 0.18 },
  shaft: { radius: 3.6, color: 0xffb070, opacity: 0.045 },
} as const;

export const MARKINGS = {
  junctionClear: 24, // m: no lane dashes this close to the crossing
  dashSpacing: 9, // m
  dashLength: 3, // m
  lineWidth: 0.15, // m
} as const;

// Real lights follow the viewer and are handed to the nearest lamps and neon signs. How many of each
// is in config/quality.ts.
export const LIGHT_POOLS = {
  spotIntensity: 1000,
  pointIntensity: 90,
  spotRange: 48, // m
  pointRange: 26, // m
  neonOffset: 4.5, // m: how far in front of its facade a neon bounce light hangs
  refresh: 0.2, // s between reassignments
} as const;

export const NEON_GLOW = 0.6; // one knob for the brightness of every neon surface
