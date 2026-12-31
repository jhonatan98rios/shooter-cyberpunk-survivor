// The building models, for every map: REAL footprints (ground slab stripped), front = +Z in the model.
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
  | "police"
  | "house_01"
  | "house_02"
  | "house_03"
  | "market_01"
  | "workshop_01"
  | "mansion_01"
  | "skip_01"
  | "pile_01"
  | "ruin_bank"
  | "ruin_block"
  | "ruin_house"
  | "ruin_mall"
  | "ruin_offices"
  | "ruin_site"
  | "ruin_station"
  | "ruin_tower"
  | "ruin_tower_top";

// `trimBelow`: the ground slab is baked into a real mesh (no Ground_Plane name), so triangles whose
// vertices are all below this local Y are cut at load time.
// `wall`: where the walls really stand near the ground, as metres inside the footprint (steps, canopies and signs
// reach further out). The side walls are `side` in, and start `front` behind the front edge; the back wall is `back` in.
// Measured on the GLBs between 0.6 and 5 m up, both sides alike: the larger number. Only fences use it.
export type Wall = { front: number; side: number; back: number };
// `solids`: what of it is in people's way on a map where they get closer than the footprint (CityMap.openLots). x: m from
// its middle, as in the model; d: m behind the front edge; top: m above the lot ground, a flat roof to stand on.
// detail: how far its small details are drawn, as a share of Quality.lodDistance: those of a low house are small themselves.
// ledge: a roof edge or something on the roof: he can stand on it, but nobody makes his way over it. Measured on the GLBs.
export type Solid = { x: readonly [number, number]; d: readonly [number, number]; top?: number; ledge?: true };
// buried: m of it that belong under the ground.
export const ASSETS: Record<AssetKey, { file: string; w: number; d: number; h: number; wall: Wall; solids?: readonly Solid[]; trimBelow?: number; dropRods?: string; detail?: number; buried?: number }> = {
  money_tower: { file: "cyberpunk_money_tower_v2", w: 29.7, d: 22.3, h: 148, wall: { front: 2.5, side: 0.5, back: 0.4 }, trimBelow: -0.1, dropRods: "SM_MoneyTower_Props" },
  tower: { file: "cyberpunk_tower", w: 31.2, d: 29.7, h: 86.4, wall: { front: 2, side: 1.6, back: 1.1 } },
  brutalist: { file: "cyberpunk_brutalist_tower", w: 17.4, d: 13.1, h: 48.6, wall: { front: 1, side: 0.7, back: 0 } },
  building: { file: "cyberpunk_building_v2", w: 16, d: 14, h: 24.7, wall: { front: 2.5, side: 2.3, back: 2.3 } },
  construction: { file: "building_under_construction", w: 35.6, d: 22, h: 19.7, wall: { front: 9.5, side: 8.3, back: 1.8 } },
  fastfood: { file: "future_fastfood", w: 19.8, d: 14.1, h: 11.9, wall: { front: 2, side: 1, back: 0.6 } },
  grocery: { file: "cyberpunk_grocery_v2", w: 27, d: 17, h: 10, wall: { front: 7, side: 5.6, back: 1.1 }, solids: [
    { x: [-8.2, 8.2], d: [5, 16.2], top: 4.46 },
    { x: [-8.2, 8.2], d: [4.3, 5], top: 6.06, ledge: true },
    { x: [-8.2, 8.2], d: [16.2, 16.7], top: 6.06, ledge: true },
    { x: [-8.6, -8.2], d: [5, 16.2], top: 6.06, ledge: true },
    { x: [8.2, 8.6], d: [5, 16.2], top: 6.06, ledge: true },
    { x: [-3.5, 1.5], d: [10, 14], top: 7.16, ledge: true }, // machines on the roof
    { x: [1.5, 4.5], d: [10, 13], top: 7.56, ledge: true },
    { x: [5, 6.6], d: [3.8, 4.3], top: 2.1, ledge: true }, // vending machine
  ] },
  neon_mall: { file: "neon_grocery", w: 49.9, d: 30.6, h: 26, wall: { front: 8, side: 2.4, back: 1.6 } },
  soviet: { file: "soviet_u_block_optimized", w: 85.3, d: 29.8, h: 39.7, wall: { front: 3.5, side: 0.7, back: 2.6 }, solids: [
    // two wings with a porch each, and the yard between them
    { x: [-42.65, -20.2], d: [2.5, 29.8] },
    { x: [22.4, 42.65], d: [2.5, 29.8] },
    { x: [-20.2, 22.4], d: [10, 29.8] },
    { x: [-35.2, -28.9], d: [0, 2.5] },
    { x: [30.6, 37], d: [0, 2.5] },
  ] },
  bank: { file: "cyberpunk_bank_v2", w: 60.4, d: 44.7, h: 56, wall: { front: 5.5, side: 5.3, back: 3 } },
  police: { file: "future_police_station", w: 46.6, d: 25.2, h: 35.1, wall: { front: 4, side: 1.2, back: 1.2 } },
  // The suburb (art/buildings/export_suburb.py). The first of the solids are the walls. A porch or a shop open to the street
  // counts as wall: whoever got in there could jump through the slab above.
  house_01: { file: "suburb/house_01", detail: 0.5, w: 13.7, d: 10.05, h: 5.8, wall: { front: 0.6, side: 0.35, back: 0.45 }, solids: [
    { x: [-6.5, 6.5], d: [0.6, 9.6], top: 3.5 },
    { x: [-5.5, -3.5], d: [6.6, 8.6], top: 5.8, ledge: true }, // water tank
  ] },
  house_02: { file: "suburb/house_02", detail: 0.5, w: 13.7, d: 10.05, h: 8.85, wall: { front: 0.6, side: 0.35, back: 0.45 }, solids: [
    { x: [-6.5, 6.5], d: [0.6, 9.6], top: 6.55 },
    { x: [-5.5, -3.5], d: [6.6, 8.6], top: 8.85, ledge: true },
  ] },
  house_03: { file: "suburb/house_03", detail: 0.5, w: 5.22, d: 15.3, h: 11.86, wall: { front: 0.95, side: 0.1, back: 0.35 }, solids: [
    { x: [-2.21, 2.09], d: [0.95, 14.95], top: 9.6 }, // it leans: in the middle between its foot and its roof
    { x: [-1.61, 0.45], d: [12.4, 14.5], top: 11.86, ledge: true },
  ] },
  market_01: { file: "suburb/market_01", detail: 0.5, w: 8.6, d: 10.65, h: 8.85, wall: { front: 1.35, side: 0.3, back: 0.3 }, solids: [
    { x: [-4, 4], d: [1.35, 10.35], top: 6.55 },
    { x: [1.3, 3.3], d: [7.6, 9.7], top: 8.85, ledge: true },
    { x: [0, 2.85], d: [0.48, 1.12], top: 1.1, ledge: true }, // freezer and water on the sidewalk
    { x: [-4, -3.35], d: [0.53, 0.97], top: 0.77, ledge: true }, // crates
    { x: [-1.02, -0.4], d: [0.53, 0.97], top: 0.77, ledge: true },
  ] },
  workshop_01: { file: "suburb/workshop_01", detail: 0.5, w: 8.6, d: 11.42, h: 8.85, wall: { front: 2.12, side: 0.3, back: 0.3 }, solids: [
    { x: [-4, 4], d: [2.12, 11.12], top: 6.55 },
    { x: [1.3, 3.3], d: [8.4, 10.5], top: 8.85, ledge: true },
    { x: [-3.15, -1.45], d: [0.08, 2.12], top: 1.15, ledge: true }, // the broken car
    { x: [-0.6, 2.6], d: [1.02, 2.12], top: 1.05, ledge: true }, // tires and the compressor
  ] },
  mansion_01: { file: "suburb/mansion_01", detail: 0.5, w: 30.94, d: 28.98, h: 13.8, wall: { front: 0.53, side: 0.47, back: 0.45 }, solids: [
    { x: [-15, 3], d: [10.53, 28.53], top: 6.55 }, // the roof around the third floor, in four parts
    { x: [3, 13], d: [10.53, 19.03], top: 6.55 },
    { x: [13, 15], d: [10.53, 28.53], top: 6.55 },
    { x: [3, 13], d: [27.03, 28.53], top: 6.55 },
    { x: [-15, -7], d: [0.53, 10.53], top: 3.5 }, // the wings, with the yard between them: the way up is over one of them
    { x: [7, 15], d: [0.53, 10.53], top: 3.5 },
    { x: [3, 13], d: [19.03, 27.03], top: 9.6 }, // the third floor
    { x: [-4.2, 4.2], d: [7.93, 10.53], top: 3.55, ledge: true }, // the balcony, and the portal under it
    { x: [-7, -4.2], d: [0.53, 0.83], top: 2.68, ledge: true }, // the wall to the street, the posts of the gate and its leaves
    { x: [4.2, 7], d: [0.53, 0.83], top: 2.68, ledge: true },
    { x: [-4.2, -3.4], d: [0.25, 1.05], top: 2.9, ledge: true },
    { x: [3.4, 4.2], d: [0.25, 1.05], top: 2.9, ledge: true },
    { x: [-3.55, -3.45], d: [1.05, 4.3], top: 2.6, ledge: true },
    { x: [3.45, 3.55], d: [1.05, 4.3], top: 2.6, ledge: true },
    { x: [-13.6, -4.6], d: [22.13, 27.13], top: 7.17, ledge: true }, // the pool
    { x: [0.95, 2.25], d: [27.13, 28.13], top: 8.3, ledge: true }, // the barbecue
    { x: [13.3, 14.7], d: [20.53, 22.93], top: 7.8, ledge: true }, // the generator
    { x: [-14.8, -11.2], d: [10.8, 11.2], top: 7.5, ledge: true }, // the sandbags of the lookout
    { x: [8, 12.8], d: [24.83, 26.63], top: 11.6, ledge: true }, // the water tanks
  ] },
  // Its garbage (maps/suburb/garbage.ts). Lower than PLAYER.jump.step he just walks over it.
  skip_01: { file: "suburb/skip_01", detail: 0.5, w: 4.91, d: 3.16, h: 2.44, wall: { front: 0.78, side: 0.8, back: 0.44 }, solids: [
    { x: [-1.62, 1.67], d: [0.78, 2.6], top: 1.5, ledge: true }, // up to the bags in it
    { x: [-2.25, -1.62], d: [0.5, 2.1], top: 0.5, ledge: true }, // bags beside it
    { x: [1.67, 2.25], d: [0.65, 1.95], top: 0.45, ledge: true },
  ] },
  pile_01: { file: "suburb/pile_01", detail: 0.5, w: 2.72, d: 1.4, h: 1.83, wall: { front: 0.2, side: 0.05, back: 0 }, solids: [
    { x: [0.07, 0.75], d: [0.62, 1.34], top: 1.42, ledge: true }, // the fridge
    { x: [-1.3, 0.07], d: [0.3, 1.34], top: 0.8, ledge: true }, // bags
    { x: [0.75, 1.3], d: [0.35, 1.34], top: 0.4, ledge: true }, // the crate and one more
  ] },
  // The ruins of the desert (art/desert/build_ruins.py prints these). Rubble low enough to stand on is a ledge: nobody runs over it.
  ruin_bank: { file: "desert/ruin_bank", w: 57.66, d: 42.73, h: 32.62, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-26.8, 27.2], d: [8, 38] },
    { x: [-22.8, -4.8], d: [4, 8] },
    { x: [-4.8, 9.2], d: [6, 8] },
    { x: [-24.8, -12.8], d: [2, 4] },
    { x: [13.2, 25.2], d: [6, 8] },
    { x: [-16.8, -12.8], d: [38, 40], top: 6, ledge: true },
    { x: [-14.8, -10.8], d: [40, 42], top: 6, ledge: true },
    { x: [-2.8, 1.2], d: [4, 6] },
    { x: [1.2, 5.2], d: [38, 40], top: 6, ledge: true },
    { x: [21.2, 25.2], d: [4, 6] },
    { x: [-24.8, -22.8], d: [4, 6] },
    { x: [-10.8, -8.8], d: [2, 4] },
    { x: [9.2, 11.2], d: [4, 6] },
    { x: [13.2, 15.2], d: [4, 6] },
    { x: [23.2, 25.2], d: [2, 4] },
  ] },
  ruin_block: { file: "desert/ruin_block", w: 91.55, d: 33.83, h: 32.55, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-43.8, 32.2], d: [20, 34] },
    { x: [-45.8, -21.8], d: [8, 20] },
    { x: [18.2, 28.2], d: [8, 20] },
    { x: [32.2, 40.2], d: [20, 32] },
    { x: [-5.8, 18.2], d: [18, 20] },
    { x: [-45.8, -43.8], d: [20, 30] },
    { x: [28.2, 30.2], d: [10, 16], top: 8, ledge: true },
    { x: [34.2, 40.2], d: [32, 34] },
    { x: [40.2, 42.2], d: [24, 30] },
    { x: [-7.8, -3.8], d: [4, 6] },
    { x: [-7.8, -3.8], d: [6, 8], top: 8, ledge: true },
    { x: [-3.8, -1.8], d: [2, 6], top: 8, ledge: true },
    { x: [16.2, 20.2], d: [2, 4], top: 8, ledge: true },
    { x: [16.2, 20.2], d: [4, 6], top: 9, ledge: true },
    { x: [28.2, 30.2], d: [16, 20], top: 7, ledge: true },
    { x: [36.2, 40.2], d: [18, 20] },
    { x: [42.2, 44.2], d: [22, 26], top: 8, ledge: true },
    { x: [42.2, 46.2], d: [26, 28], top: 7, ledge: true },
    { x: [-5.8, -3.8], d: [2, 4] },
    { x: [20.2, 22.2], d: [6, 8] },
  ] },
  ruin_house: { file: "desert/ruin_house", w: 15.41, d: 10.05, h: 8.48, buried: 2.28, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [0.3, 4.3], d: [2, 8], top: 4.28, ledge: true },
    { x: [-5.7, -3.7], d: [0, 10] },
    { x: [-3.7, 0.3], d: [2, 6], top: 5.28, ledge: true },
    { x: [-3.7, 0.3], d: [0, 2], top: 7.28, ledge: true },
    { x: [2.3, 6.3], d: [8, 10], top: 4.28, ledge: true },
    { x: [4.3, 8.3], d: [6, 8], top: 4.28, ledge: true },
  ] },
  ruin_mall: { file: "desert/ruin_mall", w: 56.86, d: 31.33, h: 21.39, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-24.4, 23.6], d: [8, 30] },
    { x: [-12.4, 21.6], d: [6, 8] },
    { x: [-18.4, -4.4], d: [2, 6], top: 6, ledge: true },
    { x: [-24.4, -18.4], d: [4, 8], top: 7, ledge: true },
    { x: [-18.4, -10.4], d: [30, 32], top: 8, ledge: true },
    { x: [-4.4, 3.6], d: [2, 4], top: 5, ledge: true },
    { x: [-0.4, 5.6], d: [4, 6], top: 5, ledge: true },
    { x: [3.6, 9.6], d: [30, 32] },
    { x: [-22.4, -18.4], d: [2, 4], top: 6, ledge: true },
    { x: [-22.4, -18.4], d: [30, 32], top: 9, ledge: true },
    { x: [-16.4, -12.4], d: [6, 8], top: 6, ledge: true },
    { x: [-4.4, -0.4], d: [4, 6], top: 6, ledge: true },
    { x: [17.6, 21.6], d: [2, 4], top: 6, ledge: true },
    { x: [21.6, 23.6], d: [4, 8], top: 6, ledge: true },
    { x: [23.6, 25.6], d: [20, 24] },
    { x: [-4.4, -2.4], d: [30, 32] },
  ] },
  ruin_offices: { file: "desert/ruin_offices", w: 19.55, d: 14.06, h: 18.84, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-7.8, 6.2], d: [2, 12] },
    { x: [-5.8, 2.2], d: [0, 2] },
    { x: [-9.8, -7.8], d: [8, 12] },
    { x: [6.2, 10.2], d: [0, 2], top: 6, ledge: true },
    { x: [4.2, 6.2], d: [0, 2] },
  ] },
  ruin_site: { file: "desert/ruin_site", w: 23.55, d: 16.02, h: 21.3, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-9.8, 10.2], d: [2, 14] },
    { x: [-11.8, -9.8], d: [4, 8], top: 8, ledge: true },
    { x: [-9.8, -5.8], d: [0, 2], top: 8, ledge: true },
  ] },
  ruin_station: { file: "desert/ruin_station", w: 52.24, d: 30.59, h: 26.05, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-12.1, 25.9], d: [6, 26] },
    { x: [-20.1, -12.1], d: [6, 14] },
    { x: [-4.1, 23.9], d: [26, 28] },
    { x: [-14.1, 1.9], d: [4, 6], top: 7, ledge: true },
    { x: [-0.1, 11.9], d: [2, 4], top: 7, ledge: true },
    { x: [1.9, 11.9], d: [4, 6], top: 8, ledge: true },
    { x: [-14.1, -12.1], d: [14, 22] },
    { x: [-20.1, -18.1], d: [20, 26], top: 6, ledge: true },
    { x: [-16.1, -14.1], d: [20, 26], top: 7, ledge: true },
    { x: [-6.1, -0.1], d: [2, 4], top: 6, ledge: true },
    { x: [-24.1, -22.1], d: [12, 16], top: 9, ledge: true },
    { x: [-20.1, -16.1], d: [14, 16] },
    { x: [-18.1, -14.1], d: [16, 18], top: 9, ledge: true },
    { x: [-18.1, -14.1], d: [18, 20], top: 8, ledge: true },
    { x: [-14.1, -12.1], d: [22, 26], top: 9, ledge: true },
    { x: [15.9, 17.9], d: [0, 4], top: 6, ledge: true },
    { x: [17.9, 19.9], d: [0, 4], top: 7, ledge: true },
    { x: [19.9, 23.9], d: [4, 6], top: 9, ledge: true },
    { x: [17.9, 19.9], d: [28, 30] },
  ] },
  ruin_tower: { file: "desert/ruin_tower", w: 40.97, d: 39.75, h: 51.53, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-12.5, 13.5], d: [4, 30] },
    { x: [-8.5, 13.5], d: [30, 32] },
    { x: [-16.5, -12.5], d: [12, 22] },
    { x: [-18.5, -14.5], d: [26, 34] },
    { x: [-14.5, -12.5], d: [2, 12] },
    { x: [13.5, 15.5], d: [4, 14] },
    { x: [-16.5, -14.5], d: [4, 12], top: 6, ledge: true },
    { x: [-20.5, -18.5], d: [26, 32], top: 8, ledge: true },
    { x: [3.5, 9.5], d: [32, 34] },
    { x: [15.5, 17.5], d: [10, 16] },
    { x: [-18.5, -14.5], d: [34, 36], top: 8, ledge: true },
    { x: [-16.5, -14.5], d: [0, 4], top: 7, ledge: true },
    { x: [1.5, 5.5], d: [34, 36] },
    { x: [5.5, 7.5], d: [34, 38], top: 9, ledge: true },
    { x: [-16.5, -14.5], d: [22, 24] },
    { x: [-12.5, -10.5], d: [30, 32] },
    { x: [3.5, 5.5], d: [36, 38] },
    { x: [5.5, 7.5], d: [38, 40] },
    { x: [7.5, 9.5], d: [34, 36] },
    { x: [17.5, 19.5], d: [12, 14] },
  ] },
  ruin_tower_top: { file: "desert/ruin_tower_top", w: 44.05, d: 36.75, h: 31.13, buried: 4, wall: { front: 0, side: 0, back: 0 }, solids: [
    { x: [-14, 18], d: [10, 28] },
    { x: [6, 16], d: [2, 10] },
    { x: [-12, -4], d: [4, 10] },
    { x: [-20, -14], d: [16, 22] },
    { x: [-12, 4], d: [28, 30] },
    { x: [6, 16], d: [28, 30] },
    { x: [-18, -14], d: [28, 32] },
    { x: [-10, -2], d: [30, 32] },
    { x: [2, 6], d: [4, 8] },
    { x: [8, 16], d: [0, 2] },
    { x: [18, 20], d: [22, 28] },
    { x: [-18, -14], d: [14, 16] },
    { x: [-14, -12], d: [0, 4], top: 6, ledge: true },
    { x: [-6, -2], d: [32, 34], top: 7, ledge: true },
    { x: [-16, -14], d: [12, 14] },
    { x: [-16, -14], d: [22, 24] },
    { x: [-14, -12], d: [8, 10] },
    { x: [-6, -4], d: [2, 4] },
    { x: [2, 4], d: [2, 4] },
    { x: [4, 6], d: [8, 10] },
    { x: [16, 18], d: [8, 10] },
  ] },
};
