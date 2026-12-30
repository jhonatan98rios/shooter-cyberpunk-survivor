import type { WeaponType } from "../weapons/types";
import { EXPLOSIONS } from "./explosions";

// Fixed stats, no random rolls. Units: metres, seconds, radians. The viewmodel poses are in camera space.
// The models are built by art/viewmodel/build_viewmodel.py (rules for a new one: docs/viewmodel.md).

export const HANDS = {
  model: "/3D/viewmodel/hand.glb", // one right hand; the left one is its mirror image
  // Where each forearm points, from the weapon: the elbows are off screen.
  elbow: { R: [0.18, -0.25, 0.38], L: [-0.38, -0.25, 0.38] },
} as const;

// Shared by every weapon.
export const SHOT_FX = {
  tracer: { width: 0.014, color: [3, 2, 1], speed: 320, length: 7 }, // m, colour above 1.0, m/s, m

  decals: { count: 40, radius: 0.045, opacity: 0.85 },

  sparks: {
    count: 160, // pool size
    perHit: 10,
    size: 0.06, // m
    color: [4, 2.2, 0.8],
    speed: [1.5, 5], // m/s along the surface normal, random between
    spread: 1.8, // m/s sideways
    lift: [-0.5, 2.2], // m/s upward, random between
    life: [0.15, 0.4], // s
    gravity: 9.8, // m/s²
  },
} as const;

// Procedural viewmodel animation of a pistol. Heavier weapons change a few numbers.
const VIEW = {
  drawTime: 0.45, // s to bring the weapon up
  drawDrop: 0.35, // m below its pose at the start of the draw
  drawPitch: 0.6, // rad
  aimRate: 16, // 1/s: how fast it blends between hip and aimed
  aimHipCut: 0.85, // bob, sway and recoil shrink by this much when fully aimed
  aimKickKeep: 0.4, // recoil shrinks by this much when aimed
  kickDecay: 17, // 1/s
  kickBack: 0.06, // m
  kickLift: 0.008, // m
  kickPitch: 0.16, // rad
  dipSide: 0.03, // m, reload dip
  dipDrop: 0.17, // m
  dipPitch: 0.35, // rad
  dipYaw: 0.1, // rad
  dipRoll: 0.35, // rad
  bobRate: 4, // rad/s at rest; grows with walking speed
  bobRateSpeed: 1.1, // extra rad/s per m/s of speed
  bobSpeedFull: 4.5, // m/s at which the bob is 1
  bobSpeedMax: 1.8, // bob cap
  bobSide: 0.007, // m
  bobLift: 0.008, // m
  bobRoll: 0.01, // rad
  speedCap: 12, // m/s, speed used for bob
  speedSmooth: 10, // 1/s
  swayRate: 12, // 1/s
  swayLimit: 4, // rad/s of look speed that counts
  swayMove: 0.004, // m per rad/s
  swayYaw: 0.012, // rad per rad/s
  swayPitch: 0.008, // rad per rad/s
  breatheRate: 1.6, // rad/s
  breatheSize: 0.0015, // m
};

const FLASH: WeaponType["flash"] = {
  time: 0.05, // s
  scale: [0.08, 0.14], // m, random between
  color: [3, 2.2, 1.2], // above 1.0 so it blooms
  handsLight: 2.5, // intensity on the hands, at the start of the flash
  worldLight: 220, // intensity on the city, at the start of the flash
  worldLightRange: 22, // m
};

const PISTOL_SOUND = { gain: 0.5, length: 0.25, bright: 5000, thump: 160 };
const BASE = { dryCooldown: 0.25, range: 250, pellets: 1, slideTravel: 0, flash: FLASH } as const;
const LONG_GUN = { ...VIEW, drawTime: 0.55, kickBack: 0.035, kickPitch: 0.05, kickLift: 0.003 };

// The pistol is the reference the player's levels are balanced on.
export const PISTOL = {
  ...BASE,
  name: "Pistol",
  asset: "/3D/viewmodel/pistol",
  magSize: 12,
  cooldown: 0.68,
  reloadTime: 1.35,
  damage: 20,
  spread: { hip: 0, aim: 0 },
  restPos: [0.12, -0.15, -0.36],
  adsDistance: 0.36,
  aimFov: 70,
  slideTravel: 0.028,
  sound: PISTOL_SOUND,
  view: VIEW,
} as const satisfies WeaponType;

// Among the pistols and among the automatics, more damage per bullet means a slower gun. A test holds them to it.
const ALL = {
  pistol: PISTOL,
  dual: {
    ...PISTOL,
    name: "Dual pistols",
    dual: 0.17,
    magSize: 24,
    cooldown: 0.4,
    reloadTime: 2.1,
    damage: 16,
    spread: { hip: 0.012, aim: 0.012 },
    restPos: [0, -0.16, -0.38],
  },
  revolver: {
    ...BASE,
    name: "Revolver",
    asset: "/3D/viewmodel/revolver",
    magSize: 6,
    cooldown: 0.85,
    reloadTime: 1.8,
    damage: 65,
    spread: { hip: 0.004, aim: 0 },
    restPos: [0.12, -0.15, -0.36],
    adsDistance: 0.36,
    aimFov: 62,
    sound: { gain: 0.7, length: 0.4, bright: 4200, thump: 120 },
    view: { ...VIEW, kickDecay: 9, kickBack: 0.08, kickPitch: 0.38 },
  },
  smg: {
    ...BASE,
    name: "SMG",
    asset: "/3D/viewmodel/smg",
    magSize: 32,
    cooldown: 0.07,
    reloadTime: 1.6,
    damage: 6,
    spread: { hip: 0.024, aim: 0.008 },
    restPos: [0.12, -0.17, -0.34],
    adsDistance: 0.3,
    aimFov: 60,
    sound: { gain: 0.36, length: 0.16, bright: 5600, thump: 190 },
    view: { ...LONG_GUN, drawTime: 0.45, kickBack: 0.02, kickPitch: 0.03 },
  },
  rifle: {
    ...BASE,
    name: "Rifle",
    asset: "/3D/viewmodel/rifle",
    magSize: 30,
    cooldown: 0.22,
    reloadTime: 1.9,
    damage: 32,
    spread: { hip: 0.016, aim: 0.002 },
    restPos: [0.12, -0.18, -0.33],
    adsDistance: 0.3,
    aimFov: 50,
    sound: { gain: 0.48, length: 0.24, bright: 4600, thump: 140 },
    view: LONG_GUN,
  },
  lmg: {
    ...BASE,
    name: "Machine gun",
    asset: "/3D/viewmodel/lmg",
    magSize: 90,
    cooldown: 0.085,
    reloadTime: 3.6,
    damage: 11,
    spread: { hip: 0.034, aim: 0.014 },
    restPos: [0.13, -0.2, -0.33],
    adsDistance: 0.3,
    aimFov: 58,
    sound: { gain: 0.52, length: 0.22, bright: 3800, thump: 115 },
    view: { ...LONG_GUN, drawTime: 0.8, swayMove: 0.007, kickBack: 0.03, kickPitch: 0.035 },
  },
  shotgun: {
    ...BASE,
    name: "Shotgun",
    asset: "/3D/viewmodel/shotgun",
    magSize: 7,
    cooldown: 0.8,
    reloadTime: 2.4,
    range: 60,
    damage: 14,
    pellets: 9,
    spread: { hip: 0.065, aim: 0.045 },
    restPos: [0.13, -0.18, -0.36],
    adsDistance: 0.34,
    aimFov: 60,
    pump: {
      delay: 0.2,
      back: 0.13,
      hold: 0.05,
      forward: 0.16,
      travel: 0.06,
      pitch: 0.12,
      roll: -0.2,
      shell: { velocity: [1.1, 1.4, 0.3], spin: 16, life: 0.6 },
    },
    sound: { gain: 0.8, length: 0.45, bright: 3200, thump: 95 },
    view: { ...LONG_GUN, kickDecay: 8, kickBack: 0.1, kickPitch: 0.22 },
  },
  sniper: {
    ...BASE,
    name: "Sniper",
    asset: "/3D/viewmodel/sniper",
    magSize: 5,
    cooldown: 1.2,
    reloadTime: 2.6,
    range: 500,
    damage: 105,
    spread: { hip: 0.05, aim: 0 },
    restPos: [0.13, -0.19, -0.33],
    adsDistance: 0.2,
    aimFov: 16,
    scope: true,
    sound: { gain: 0.85, length: 0.6, bright: 3600, thump: 80 },
    view: { ...LONG_GUN, drawTime: 0.7, kickDecay: 6, kickBack: 0.12, kickPitch: 0.2 },
  },
  grenade: {
    ...BASE,
    name: "Grenade launcher",
    asset: "/3D/viewmodel/grenade",
    magSize: 6,
    cooldown: 0.6,
    reloadTime: 3,
    damage: EXPLOSIONS.grenade.damage,
    spread: { hip: 0, aim: 0 },
    projectile: { speed: 38, gravity: 12, size: 0.09, explosion: EXPLOSIONS.grenade },
    restPos: [0.13, -0.19, -0.33],
    adsDistance: 0.3,
    aimFov: 60,
    sound: { gain: 0.6, length: 0.3, bright: 1400, thump: 110 },
    view: { ...LONG_GUN, kickDecay: 9, kickBack: 0.07, kickPitch: 0.14 },
  },
  launcher: {
    ...BASE,
    name: "Missile launcher",
    asset: "/3D/viewmodel/launcher",
    magSize: 3,
    cooldown: 1,
    reloadTime: 3.4,
    damage: EXPLOSIONS.missile.damage,
    spread: { hip: 0, aim: 0 },
    projectile: { speed: 70, gravity: 0, size: 0.13, explosion: EXPLOSIONS.missile },
    restPos: [0.17, -0.22, -0.36],
    adsDistance: 0.34,
    aimFov: 50,
    sound: { gain: 0.8, length: 0.6, bright: 1800, thump: 70 },
    view: { ...LONG_GUN, drawTime: 0.9, kickDecay: 7, kickBack: 0.1, kickPitch: 0.1 },
  },
} as const satisfies Record<string, WeaponType>;

export type WeaponId = keyof typeof ALL;
export const WEAPONS: Record<WeaponId, WeaponType> = ALL;

// From the most to the least likely on a level-up card, before any was taken.
export const WEAPON_ORDER = Object.keys(WEAPONS) as WeaponId[];
export const START_WEAPON: WeaponId = "pistol"; // the only one at the start of a run
export const WEAPON_LIMIT = 4; // slots: how many he can carry
