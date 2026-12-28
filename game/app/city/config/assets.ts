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
