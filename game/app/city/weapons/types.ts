import type { Projectile } from "../fx/rockets";

// What a weapon is, as data. A new one is a new entry in config/weapons.ts and its GLB; only a different
// way of firing needs new code. Units: metres, seconds, radians.

type Vec3 = readonly [number, number, number];
type Range = readonly [number, number];

export type WeaponType = {
  name: string; // on the HUD

  magSize: number;
  cooldown: number; // s between shots while the trigger is held
  dryCooldown: number; // s after clicking on an empty magazine
  reloadTime: number; // s
  range: number; // m
  damage: number; // per bullet on an enemy (a head hit multiplies it), or at the centre of a blast
  pellets: number; // bullets per shot
  spread: { hip: number; aim: number }; // rad, how far a bullet can stray from the crosshair
  projectile?: Projectile; // fires this instead of bullets

  // asset + ".glb" holds the empties socket_R and socket_L (at least one), muzzle and sight, and may have a
  // node called slide. asset + ".svg" is the icon. See docs/viewmodel.md.
  asset: string;
  dual?: number; // one gun in each hand, each this far (m) from the centre. They take turns and cannot aim
  restPos: Vec3; // hip pose of the handle, camera space
  adsDistance: number; // m from the eye to the sights when aiming
  aimFov: number; // degrees, vertical field of view when aiming
  scope?: boolean; // aiming hides the weapon and shows the scope picture
  slideTravel: number; // m the slide jumps back on a shot
  pump?: PumpAction; // worked by the left hand after each shot. The model needs the nodes pump and shell
  sound: ShotSound;

  view: Record<
    | "drawTime" | "drawDrop" | "drawPitch"
    | "aimRate" | "aimHipCut" | "aimKickKeep"
    | "kickDecay" | "kickBack" | "kickLift" | "kickPitch"
    | "dipSide" | "dipDrop" | "dipPitch" | "dipYaw" | "dipRoll"
    | "bobRate" | "bobRateSpeed" | "bobSpeedFull" | "bobSpeedMax" | "bobSide" | "bobLift" | "bobRoll"
    | "speedCap" | "speedSmooth"
    | "swayRate" | "swayLimit" | "swayMove" | "swayYaw" | "swayPitch"
    | "breatheRate" | "breatheSize",
    number
  >;
  flash: { time: number; scale: Range; color: Vec3; handsLight: number; worldLight: number; worldLightRange: number };
};

export type PumpAction = {
  delay: number; // s after the shot
  back: number; // s to pull it back; the empty shell flies out at the end
  hold: number; // s
  forward: number; // s
  travel: number; // m
  pitch: number; // rad the weapon tips up while pulled
  roll: number; // rad, negative leans it to the right and shows the hand
  shell: { velocity: Vec3; spin: number; life: number }; // m/s right, up and forward; rad/s; s
};

export type ShotSound = {
  gain: number;
  length: number; // s
  bright: number; // Hz, where the noise starts: lower is duller
  thump: number; // Hz, the low hit under it
};
