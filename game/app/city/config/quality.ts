// Quality tiers. The look is the same in both; what changes is what it costs. `low` is for phones and
// tablets (a coarse pointer): fewer pixels, no multisampling, a smaller shadow map, no extra scene
// renders (the ink outline and the puddle mirror each draw the whole city again) and fewer real lights.
// `?quality=low` or `?quality=high` in the URL forces one, for testing.

export type QualityName = "high" | "low";

export type Quality = {
  name: QualityName;
  pixelRatioMax: number; // render scale cap: 2 means up to 4x the pixels of a 1x screen
  msaaSamples: number; // multisampling of the composer's target (0 = off)
  shadowMap: number; // sun shadow map size, texels per side
  outline: boolean; // ink outline pass: one extra render of the scene
  puddles: boolean; // planar mirror for the wet street: one extra render of the scene
  lightSpots: number; // pooled spot lights that follow the viewer (neon.ts)
  lightPoints: number; // pooled point lights that follow the viewer
};

export const QUALITY_TIERS: Record<QualityName, Quality> = {
  high: { name: "high", pixelRatioMax: 2, msaaSamples: 4, shadowMap: 4096, outline: true, puddles: true, lightSpots: 8, lightPoints: 6 },
  low: { name: "low", pixelRatioMax: 1, msaaSamples: 0, shadowMap: 2048, outline: false, puddles: false, lightSpots: 4, lightPoints: 3 },
};

// `search` is location.search; `coarsePointer` is matchMedia("(pointer: coarse)").matches.
export function pickQuality(search: string, coarsePointer: boolean): Quality {
  const forced = new URLSearchParams(search).get("quality");
  if (forced === "low" || forced === "high") return QUALITY_TIERS[forced];
  return QUALITY_TIERS[coarsePointer ? "low" : "high"];
}

export function detectQuality(): Quality {
  return pickQuality(window.location.search, window.matchMedia("(pointer: coarse)").matches);
}
