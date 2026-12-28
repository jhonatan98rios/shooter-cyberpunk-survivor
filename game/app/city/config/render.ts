// Renderer, camera, lights and post-processing. Night scene under a sky that is always covered (nuclear winter: no sun,
// no moon). The sky itself stays black: the city does not light the clouds. A cool key light and a dim sky fill
// only keep shapes readable, then
// everything else is neon, lamps and an environment map of coloured panels (see world/neon.ts).
import { AV2_Z } from "../maps/downtown/plan";

export const RENDER = {
  sky: 0x171136, // fog and sky share one colour: the fog is what makes distant neon glow
  skyInline: 0x03032b, // the same sky after tone mapping and grade, where materials grade themselves (fog comes after that)
  fogDensity: 0.0042,
  exposure: 1.0,
  environmentIntensity: 0.2,

  // far: the orbit views look at the whole map from far away. First person ends where the fog has swallowed
  // everything: how far that is depends on the quality tier (config/quality.ts, viewDistance and fogDensity).
  camera: { fovOrbit: 50, fovFps: 70, near: 0.1, far: 2500 },

  // simpleSky: for the low and medium quality tiers, where it is nearly the only light and the violet would tint everything
  hemisphere: { sky: 0x5a4fa8, simpleSky: 0x7a70a0, ground: 0x14122a, intensity: 0.4 },
  sun: { // the key light: only a name, there is no sun in the world of the game
    color: 0x7f8cff,
    intensity: 0.7,
    // Light and target are both centred on z = zCentre (the middle of the map) so the direction stays
    // (-260, 150, 110) towards the origin, from 1.7 times as far: the whole city is in front of the light. The
    // shadow box is fitted around every building and the ring of avenues, as the light sees them, plus about 10 m.
    zCentre: 15,
    position: [-442, 255, 187],
    // The sun never moves, so the shadow map is drawn once. In first person the enemies cast shadows, and
    // those are redrawn this often (s): at walking speed that is a few centimetres between updates.
    shadowInterval: 0.05,
    shadowBox: { left: -242, right: 352, top: 355, bottom: -250, near: 30, far: 960 },
    bias: -0.0005, // share of near..far
    normalBias: 0.06,
  },
  // Two coloured lights at the crossing of A1 and the x = 0 street; a mirrored pair at A2 (z offset by AV2_Z).
  accents: [
    { color: 0xff2a8a, intensity: 700, range: 90, position: [-14, 9, -14] },
    { color: 0x2ad4ff, intensity: 700, range: 90, position: [14, 9, 14] },
    { color: 0xff2a8a, intensity: 700, range: 90, position: [-14, 9, AV2_Z - 14] },
    { color: 0x2ad4ff, intensity: 700, range: 90, position: [14, 9, AV2_Z + 14] },
  ],

  // Building materials that read as stone or concrete are forced matte (world/lots.ts). Glass, metal,
  // neon and anything emissive are left alone. Matched by the GLB material name.
  matte: { namePattern: /^(Concrete|Sidewalk|BK2_(Stone|Marble)|GV2_(Floor|Wall)|Prefab_(Brown|Red|Orange))/i, minRoughness: 0.88, maxMetalness: 0.05 },

  // Authored emissive strengths vary wildly (one neon tube ships at 8). Flat-colour emissives are capped so
  // that colour x strength never exceeds this luminance (world/lots.ts): bright enough to glow, not a white blob.
  emissiveMaxLuminance: 1.2,
  // Mirror-like glass (roughness 0.08) turns every pooled neon light into a pin-point glint that blooms and
  // reads as a floating light bulb on the facade. Building materials are never smoother than this.
  minRoughness: 0.35,

  ground: { size: 3000, color: 0x14151c, y: -0.05 },
  bloom: { strength: 0.6, radius: 0.6, threshold: 1.2 },
  // Halos around the lamps and low coloured mist (world/haze.ts). Strengths are light added at the brightest point:
  // keep them low, enemies have to stay easy to see. How far it reaches is in config/quality.ts.
  haze: {
    lamp: { color: 0xffa860, radius: 4, strength: 0.5 },
    mist: { radius: 12, height: 4, lampStrength: 0.16, neonStrength: 0.28, ledStrength: 0.2, maxLightHeight: 5 }, // m
    directGain: 1.8, // for tiers without post-processing: there the light is added to the finished picture
  },
  // Rain (world/rain.ts), only on the max tier. The drops are sickly grey-green: the rain of a nuclear winter is toxic.
  rain: {
    box: [34, 18, 34], // m, travels with the camera. How many streaks are in it: config/quality.ts
    lift: 4, // m: middle of the box above the eye
    velocity: [2.6, -17, 1.2], // m/s: falls a little across, in the wind
    length: 0.5, // m
    width: 0.009, // m
    color: 0xa4b89c,
    strength: 0.24, // light a streak adds away from any lamp: low, enemies have to stay easy to see
    lightStrength: 0.5, // more of it next to a lamp or a neon light, in its colour
    lightReach: 7, // m
    splashes: { perStreak: 0.044, radius: 13, life: 0.28, size: [0.16, 0.1] }, // radius: m around the player. life: s. size: m
    rings: { strength: 0.14, tilt: 3, fade: 30 }, // in the puddles. fade: m, none past it
  },
  // Lightning inside the clouds (world/storm.ts, world/lightning.ts), wherever it rains (config/quality.ts). It lights a patch of
  // sky from behind the clouds and nothing in the city: only the puddles mirror it.
  storm: {
    first: [12, 25], // s of play before the first one
    every: [25, 60], // s
    delay: [1, 4], // s from the light to its thunder, near and far
    spread: 0.35, // rad to each side of where the player looks
    height: [0.3, 0.65], // rad above the horizon
    size: [0.8, 1.3],
    tilt: 0.25, // rad
    light: {
      color: 0x7f86ff,
      strength: 0.45, // weaker than the neon, which starts to bloom at 1.2
      size: [0.52, 0.3], // half the card, as a share of how far away it is
      distance: 0.88, // share of the view distance: past the buildings the fog leaves visible
      rise: 0.12, // s
      fade: 0.45, // s until a third is left
    },
    sound: { thunder: 1.5, rain: 0.018 }, // volumes. rain: low, footsteps and shots come first
  },
  // Wet-street puddles (world/puddles.ts): a planar mirror, one extra scene render per frame.
  puddles: {
    tint: 0xb8c4ff, // reflection tint (display of linear colour, slightly cool)
    strength: 0.9, // opacity of the puddle over the asphalt
    scale: 0.04, // noise frequency: lower = bigger puddles
    threshold: 0.5, // noise level where a puddle starts: higher = fewer puddles
    distortion: 0.012, // ripple wobble in the reflection
    fadeStart: 90, // metres
    fadeEnd: 200,
    mirrorRange: 250, // m: the mirror draws the buildings within this distance of the player only
    textureWidth: 640, // the reflection is rippled and faded: a quarter of the screen pixels is enough
    textureHeight: 360,
    samples: 2,
  },
  // Ink outline (world/outline.ts): costs one extra scene render per frame (see config/quality.ts).
  outline: {
    color: 0x0b0620, // dark violet ink, multiplied over the picture
    strength: 0.85,
    thickness: 1.0, // pixels
    depthThreshold: 0.08, // on the second difference of 1/z, relative
    normalThreshold: 0.6,
    fadeStart: 60, // metres: lines fade out so distant blocks do not turn to mush
    fadeEnd: 260,
  },
  // Final colour pass (world/grade.ts). Tints are multiplied in display space: grey (0x808080) = neutral.
  grade: {
    aberration: 0.025,
    shadowTint: 0x5a6ae0, // deep blue in the shadows
    highlightTint: 0xe09cf0, // magenta-pink in the lights (cyberpunk, not autumn orange)
    toneAmount: 0.4,
    contrast: 1.08,
    saturation: 1.18,
    vignette: 0.35,
    grain: 0.035,
  },
} as const;
