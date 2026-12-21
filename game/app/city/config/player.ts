// Player numbers, input bindings and HUD thresholds. Units: metres, seconds, radians.

export const PLAYER = {
  hp: 100,
  eyeHeight: 1.7, // m
  radius: 0.4, // m, collision circle
  walkSpeed: 4.5, // m/s
  runSpeed: 8, // m/s
  chestDrop: 0.35, // m below the eye: where enemies aim
  start: { x: -30, z: 15, yaw: -Math.PI / 2 }, // south sidewalk, looking east along the avenue
} as const;

// KeyboardEvent.code values.
export const KEYS = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  run: ["ShiftLeft", "ShiftRight"],
  reload: "KeyR",
} as const;

// MouseEvent.button values.
export const MOUSE = { fire: 0, aim: 2 } as const;

export const HUD = {
  lowHp: 30, // the health bar turns red at or below this
  hurtFade: 2.5, // 1/s: how fast the red flash fades
  hitFade: 5, // 1/s: how fast the hit marker fades
} as const;
