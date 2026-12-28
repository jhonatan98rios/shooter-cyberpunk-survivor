// Quality tiers and render resolutions. The player picks both in the settings menu (hud/SettingsMenu.tsx,
// saved by game/settings.ts); a touch device starts on `low` at 720p, everything else on `max` at native.
// For testing, `?quality=low|medium|high|max` in the URL forces a tier and `?off=post,lights` switches parts of
// it off (see EFFECTS).
//
// `max` is the full look. `high` keeps the lit materials but draws the city once per frame (no mirror, no ink
// outline, no live shadows). `medium` is built up from `low`, for phones: the same cheap materials and few draw
// calls, plus what costs little per pixel (a few coloured lights, the colour grade inside the materials).
// `low` is for the weakest phones: no real lights besides the sky fill and the key light, no post-processing.

export type QualityName = "max" | "high" | "medium" | "low";

export type Quality = {
  name: QualityName;
  msaaSamples: number; // multisampling of the composer's target (0 = off)
  // lite: half-size bloom, simpler colour pass. inline: straight to the screen, each material grades its own
  // colour, no bloom. none: straight to the screen, no grade
  post: "full" | "lite" | "inline" | "none";
  shadows: "live" | "static" | "off"; // live: redrawn for the enemies. static: the city only, drawn once
  shadowMap: number; // sun shadow map size, texels per side
  outline: boolean; // ink outline pass: one extra render of the scene
  puddles: boolean; // reflecting puddles: one extra render of the scene
  lightSpots: number; // pooled spot lights that follow the viewer (world/neon.ts)
  lightPoints: number; // pooled point lights that follow the viewer
  accents: 4 | 2 | 0; // coloured lights at the two crossings
  muzzleLight: boolean; // the player's shots light the street
  simpleMaterials: boolean; // Lambert instead of PBR, no environment map, building parts merged by colour
  lampShafts: boolean; // the see-through light cones under the lamps
  rain: number; // streaks of rain (world/rain.ts), 0 = dry: no rings in the puddles and no lightning either (world/lightning.ts)
  haze: number; // m: halos around the lamps and mist on the street are drawn this far (world/haze.ts), 0 = none
  textureScale: number; // of the big textures of the suburb (core/textures.ts): 0.5 takes a quarter of the memory
  lodDistance: number; // m: buildings past it are drawn without their small details
  ambient: number; // multiplies the sky light: makes up for the lights a tier does not have
  lampGlow: number; // multiplies the painted light under the lamps, which replaces the real one
  viewDistance: number; // m, first person: nothing is drawn past it
  fogDensity: number; // first person: exp2 fog that hides everything by viewDistance
};

export const QUALITY_TIERS: Record<QualityName, Quality> = {
  max: {
    name: "max", msaaSamples: 4, post: "full", shadows: "live", shadowMap: 4096, outline: true, puddles: true,
    lightSpots: 8, lightPoints: 6, accents: 4, muzzleLight: true, simpleMaterials: false, lampShafts: true, rain: 5000, haze: 220, textureScale: 1, lodDistance: Infinity, ambient: 1, lampGlow: 1,
    viewDistance: 500, fogDensity: 0.0042,
  },
  high: {
    name: "high", msaaSamples: 0, post: "lite", shadows: "static", shadowMap: 2048, outline: false, puddles: false,
    lightSpots: 3, lightPoints: 2, accents: 2, muzzleLight: true, simpleMaterials: false, lampShafts: true, rain: 4000, haze: 160, textureScale: 1, lodDistance: 80, ambient: 1.5, lampGlow: 1.5,
    viewDistance: 250, fogDensity: 0.008,
  },
  medium: {
    name: "medium", msaaSamples: 0, post: "inline", shadows: "off", shadowMap: 0, outline: false, puddles: false,
    lightSpots: 0, lightPoints: 2, accents: 2, muzzleLight: false, simpleMaterials: true, lampShafts: true, rain: 2000, haze: 90, textureScale: 0.5, lodDistance: 60, ambient: 5, lampGlow: 5,
    viewDistance: 200, fogDensity: 0.01,
  },
  low: {
    name: "low", msaaSamples: 0, post: "none", shadows: "off", shadowMap: 0, outline: false, puddles: false,
    lightSpots: 0, lightPoints: 0, accents: 0, muzzleLight: false, simpleMaterials: true, lampShafts: false, rain: 0, haze: 0, textureScale: 0.5, lodDistance: 40, ambient: 6, lampGlow: 3.5,
    viewDistance: 150, fogDensity: 0.0133,
  },
};

export const QUALITY_NAMES: QualityName[] = ["low", "medium", "high", "max"];
export const isQualityName = (v: unknown): v is QualityName => QUALITY_NAMES.includes(v as QualityName);

// Parts of a tier that `?off=` can switch off, to find out what a device is slow at. Each only ever removes work.
export const EFFECTS = {
  post: { post: "none" },
  lights: { lightSpots: 0, lightPoints: 0, accents: 0, muzzleLight: false },
  puddles: { puddles: false },
  haze: { haze: 0 },
  rain: { rain: 0 },
  pbr: { simpleMaterials: true },
  shadows: { shadows: "off", shadowMap: 0 },
} satisfies Record<string, Partial<Quality>>;
export type EffectName = keyof typeof EFFECTS;
export const isEffectName = (v: string): v is EffectName => Object.hasOwn(EFFECTS, v);

export function qualityWithout(name: QualityName, off: readonly EffectName[]): Quality {
  return Object.assign({ ...QUALITY_TIERS[name] }, ...off.map((e) => EFFECTS[e]));
}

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
