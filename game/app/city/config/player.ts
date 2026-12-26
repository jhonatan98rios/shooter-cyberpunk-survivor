// Player numbers, input bindings and HUD thresholds. Units: metres, seconds, radians.

export const PLAYER = {
  hp: 150, // at level 1
  regen: { delay: 3, rate: 0.04 }, // after `delay` s without a hit, this share of the maximum health per second
  eyeHeight: 1.7, // m
  crouch: { eyeHeight: 0.95, speed: 0.5, rate: 12 }, // eye height in m, share of the walking speed, and how fast he goes down and up (1/s)
  radius: 0.4, // m, collision circle
  // The super jump, bought in the shop. It clears a car even at a walk: 1.4 s in the air.
  jump: {
    height: 4, // m
    gravity: 16, // m/s²
    control: 2.5, // 1/s: how fast he can change his way in the air
    step: 0.6, // m he steps up on his feet: from the bonnet of a car to its roof
    airStep: 0.2, // the same while in the air
    stick: 0.25, // m the ground may drop without him leaving it: a car he stands on going down a kerb
  },
  surf: { speed: 2, hitShare: 0.05 }, // on a car at this speed (m/s) or more, only this share of the shots that would hit him standing still do
  // The dash, bought in the shop. tap: s between the two presses of the run key. cooldown: s from one start to the next.
  dash: { distance: 6, time: 0.2, cooldown: 3, tap: 0.3 }, // m, s
  // The grapple hook, bought in the shop. What it holds on to: the closest to the crosshair within `angle` rad, or the car
  // under it unless somebody is within `angleOverCar`.
  hook: {
    range: 25, // m
    nearest: 3, // m
    angle: 0.09,
    angleOverCar: 0.035,
    speed: 30, // m/s
    climb: 12, // m/s: up or down at least this fast
    time: 1, // s, then the cable lets go
    stuck: 0.15, // s without getting closer, the same
    cooldown: 4, // s from one start to the next
    keep: 8, // m/s of the pull he has left at the end
    // a person: height of his feet as he hits and m he stops short; whoever is within `radius` m of the one he hits falls too
    kick: { height: 1.5, gap: 1.1, damage: 60, radius: 2, push: 6 }, // m, m, health, m, m/s
    under: 1, // m below a drone where his feet get to
    leap: 8, // m/s up as he breaks it: out of reach of its explosion
  },
  // The falcon eyes, bought in the shop. Aim pressed twice turns his view onto the enemy closest to the crosshair.
  eyes: {
    tap: 0.3, // s between the two presses at most
    angle: 0.26, // rad off the crosshair (15 degrees)
    range: 60, // m
    airRange: 75, // m, for the helicopter
    time: 0.12, // s the turn takes
    cooldown: 6, // s from one start to the next
  },
  walkSpeed: 4.5, // m/s
  runSpeed: 8, // m/s. At this speed or more he is hardest to hit
  speedSmooth: 6, // 1/s: how fast the measured speed follows the real one
  chestDrop: 0.35, // m below the eye: where enemies aim
  start: { x: -30, z: 15, yaw: -Math.PI / 2 }, // south sidewalk, looking east along the avenue
} as const;

// Sparks of the super jump.
export const JUMP_FX = {
  color: [0.05, 1.4, 1.8],
  count: 14, // sparks at take-off, and at the hardest landing
  burst: { life: [0.2, 0.45], size: [0.04, 0.12], rise: [0.2, 1], drift: 4 },
  trail: { life: [0.25, 0.5], size: [0.08, 0.2], rise: [-0.6, 0], drift: 0.4 },
  trailEvery: 0.03, // s
  fullSpeed: 11, // m/s: a landing this fast has all the sparks, the loudest thud and the deepest dip of the weapon
  dip: { drop: 0.09, decay: 7 }, // m, 1/s: the weapon in his hands as he lands
} as const;

// What the dash does to the picture: a light blur towards the edges, or a wider view where the tier has no last pass over the picture.
export const DASH_FX = {
  rise: 0.04, // s to its full strength
  fade: 0.18, // s to nothing, after the end
  blur: 0.05, // share of the way to the centre each pixel is smeared over
  fov: 9, // degrees
} as const;

// What the falcon eyes do to the picture while he aims.
export const EYES_FX = {
  color: [0.75, 0.06, 0.03], // light added to every enemy. Red: world/grade.ts leaves that colour alone
  rate: 10, // 1/s, how fast it comes and goes
  dim: 0.45, // share of the light the rest loses, on the tiers with a last pass over the picture
  grey: 0.75, // share of its colour the rest loses, the same
} as const;

// The grapple hook.
export const HOOK_FX = {
  color: [1.8, 0.75, 0.05], // amber: cyan is for hacks
  width: 0.012, // m, of the cable
  hand: [-0.22, -0.2, -0.5], // m, where it starts, in camera space
  mark: 0.035, // m of radius per m of distance
} as const;

// KeyboardEvent.code values.
export const KEYS = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  run: ["ShiftLeft", "ShiftRight"], // twice: the dash, with the implant from the shop
  reload: "KeyR",
  hack: "KeyE", // what is under the crosshair, with a hack from the shop
  interact: "KeyF", // get into a car, get out
  crouch: "KeyC", // on and off. Not Ctrl: Ctrl+W closes the tab
  jump: "Space", // on foot, with the super jump from the shop; in the air the grapple hook
  handbrake: ["Space"],
  slots: ["Digit1", "Digit2", "Digit3", "Digit4"],
} as const;

// MouseEvent.button values.
export const MOUSE = { fire: 0, aim: 2 } as const;
export const WHEEL_PAUSE = 90; // ms: a touchpad sends dozens of wheel events for one swipe

// Touch controls (phones and tablets). Sizes are CSS pixels.
export const TOUCH = {
  stickZone: 0.5, // share of the screen width, from the left, where a touch starts the move stick
  stickRadius: 56, // px from the stick centre to full speed
  stickDeadzone: 0.12, // share of the radius that does not move the player
  stickFollow: true, // dragging past the radius pulls the stick centre along with the finger
  lookSpeed: 0.0055, // rad per px dragged on the right side
  aimLookScale: 0.5, // look speed is multiplied by this while aiming
  maxPitch: Math.PI / 2 - 0.01, // rad up or down, like the mouse look
  runStopsOnAim: true, // turning aim on turns run off
  runStopsOnRelease: true, // lifting the stick finger turns run off
  fireVibrate: 12, // ms of vibration per shot where the phone supports it, 0 for none
  button: 60, // px, every button but the ones below
  fireButton: 108, // px
  gasButton: 88, // px
  reverseButton: 72, // px
} as const;

// Centres of the round buttons on foot: px from the right and from the bottom of the safe area. They stand in an arc around
// Fire with room between them, so a thumb that goes from Aim to Fire does not land on a neighbour.
export const TOUCH_PADS = {
  fire: [78, 74],
  run: [190, 60],
  reload: [159, 155],
  aim: [78, 184],
  crouch: [159, 229],
  jump: [78, 256],
  steal: [237, 155], // also Exit, in a car
  hack: [237, 229],
} as const;

export const HUD = {
  lowHp: 0.3, // the health bar turns red at or below this share
  hurtFade: 2.5, // 1/s: how fast the red flash fades
  hitFade: 5, // 1/s: how fast the hit marker fades
} as const;
