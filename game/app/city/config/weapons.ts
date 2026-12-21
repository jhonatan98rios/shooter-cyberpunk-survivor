// First weapon: Sig Sauer P225 pistol, semi-auto, hitscan. Fixed stats, no random rolls.
// Units: metres, seconds. The viewmodel poses are in camera space.

export const PISTOL = {
  magSize: 12,
  cooldown: 0.17, // s between shots (semi-auto: one shot per click)
  dryCooldown: 0.25, // s after clicking on an empty magazine
  reloadTime: 1.35, // s
  range: 250, // m
  damage: 20, // per hit on an enemy (a head hit multiplies it, see enemies.ts)

  model: "/3D/fps_hands.glb",
  modelScale: 0.01, // the GLB is authored in centimetres
  restPos: [0.12, -0.15, -0.46], // hip pose
  adsPos: [-0.005, -0.0865, -0.36], // aiming: centred and closer, sights on the screen centre
  muzzleOffset: { y: -0.022, z: -0.005 }, // from the pistol's bounding box edge

  // Procedural viewmodel animation (the GLB has no skeleton).
  view: {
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
  },

  flash: {
    time: 0.05, // s
    scale: [0.08, 0.14], // m, random between
    color: [3, 2.2, 1.2], // above 1.0 so it blooms
    handsLight: 2.5, // intensity on the hands, at the start of the flash
    worldLight: 220, // intensity on the city, at the start of the flash
    worldLightRange: 22, // m
  },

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
