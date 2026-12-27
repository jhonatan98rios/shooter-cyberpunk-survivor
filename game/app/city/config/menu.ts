// The city behind the main menu (game/menu-scene.ts).

export const MENU = {
  still: "/menu/backdrop.webp", // the first frame of the scene, 21:9: shown until the 3D is ready, and instead of it where there is none
  fps: 30, // a menu does not need more, and the graphics card stays cool
  camera: {
    fov: 65,
    position: [0, 1.7, 30], // m: down the x = 0 street, between the two towers, which stand right of the menu
    target: [20, 24, 110],
    // a slow drift around that view. It starts from the view itself, so the still picture fades into the same one
    sway: { position: [0.6, 0.15, 0.4], target: [2.5, 1.5, 0], period: [37, 23, 31] }, // m, m, s
  },
  storm: {
    first: [3, 6], every: [6, 14], // s: more often than in the game (RENDER.storm)
    gap: { turn: 0.19, spread: 0.3 }, // the sky between the towers. turn: rad right of the view. spread: share of the one in RENDER.storm
  },
} as const;
