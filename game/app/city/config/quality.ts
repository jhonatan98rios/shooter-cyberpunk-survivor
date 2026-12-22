// Quality tiers and render resolutions. The player picks both in the settings menu (hud/SettingsMenu.tsx,
// saved by game/settings.ts); a touch device starts on `low` at 360p, everything else on `high` at native.
// `?quality=low|medium|high` in the URL forces a tier, for testing.
//
// `high` is the full look. `medium` keeps the lit materials but draws the city once per frame (no mirror, no
// ink outline, no live shadows). `low` is for the weakest phones: no shadows, no real lights besides sky and
// moon, cheap materials, few draw calls, no post-processing.

export type QualityName = "high" | "medium" | "low";

export type Quality = {
  name: QualityName;
  msaaSamples: number; // multisampling of the composer's target (0 = off)
  post: "full" | "lite" | "none"; // lite: half-size bloom, simpler colour pass. none: straight to the screen
  shadows: "live" | "static" | "off"; // live: redrawn for the enemies. static: the city only, drawn once
  shadowMap: number; // sun shadow map size, texels per side
  outline: boolean; // ink outline pass: one extra render of the scene
  puddles: "mirror" | "fake" | "off"; // mirror: one extra render of the scene. fake: a neon sheen, no reflection
  lightSpots: number; // pooled spot lights that follow the viewer (neon.ts)
  lightPoints: number; // pooled point lights that follow the viewer
  accents: 4 | 2 | 0; // coloured lights at the two crossings
  muzzleLight: boolean; // the player's shots light the street
  simpleMaterials: boolean; // Lambert instead of PBR, no environment map, building parts merged by colour
  lodDistance: number; // m: buildings past it are drawn without their small details
  ambient: number; // multiplies the sky light: makes up for the lights a tier does not have
  lampGlow: number; // multiplies the painted light under the lamps, which replaces the real one
  viewDistance: number; // m, first person: nothing is drawn past it
  fogDensity: number; // first person: exp2 fog that hides everything by viewDistance
};

export const QUALITY_TIERS: Record<QualityName, Quality> = {
  high: {
    name: "high", msaaSamples: 4, post: "full", shadows: "live", shadowMap: 4096, outline: true, puddles: "mirror",
    lightSpots: 8, lightPoints: 6, accents: 4, muzzleLight: true, simpleMaterials: false, lodDistance: Infinity, ambient: 1, lampGlow: 1,
    viewDistance: 500, fogDensity: 0.0042,
  },
  medium: {
    name: "medium", msaaSamples: 0, post: "lite", shadows: "static", shadowMap: 2048, outline: false, puddles: "fake",
    lightSpots: 3, lightPoints: 2, accents: 2, muzzleLight: true, simpleMaterials: false, lodDistance: 80, ambient: 1.5, lampGlow: 1.5,
    viewDistance: 250, fogDensity: 0.008,
  },
  low: {
    name: "low", msaaSamples: 0, post: "none", shadows: "off", shadowMap: 0, outline: false, puddles: "off",
    lightSpots: 0, lightPoints: 0, accents: 0, muzzleLight: false, simpleMaterials: true, lodDistance: 40, ambient: 6, lampGlow: 3.5,
    viewDistance: 150, fogDensity: 0.0133,
  },
};

export const QUALITY_NAMES: QualityName[] = ["low", "medium", "high"];
export const isQualityName = (v: unknown): v is QualityName => QUALITY_NAMES.includes(v as QualityName);

// ---- Resolution ------------------------------------------------------------------------------
// Lines on the short side of the picture. The HUD is HTML and always stays sharp.
export type ResolutionName = "360p" | "540p" | "720p" | "native";
export const RESOLUTIONS: Record<ResolutionName, number> = { "360p": 360, "540p": 540, "720p": 720, native: Infinity };
export const RESOLUTION_NAMES = Object.keys(RESOLUTIONS) as ResolutionName[];
export const isResolutionName = (v: unknown): v is ResolutionName => RESOLUTION_NAMES.includes(v as ResolutionName);

const PIXEL_RATIO_MAX = 2; // native stops here: past 2x nobody sees the difference, and it costs a lot

// Render pixels per CSS pixel for a view of w x h CSS pixels. Never more than the screen has.
export function pixelRatioFor(resolution: ResolutionName, w: number, h: number, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio || 1, PIXEL_RATIO_MAX, RESOLUTIONS[resolution] / Math.max(1, Math.min(w, h)));
}
