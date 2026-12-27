// The city behind the main menu (game/menu-scene.ts).

export const MENU = {
  still: "/menu/backdrop.webp", // the first frame of the scene, 21:9: shown until the 3D is ready, and instead of it where there is none
  fps: 30, // a menu does not need more, and the graphics card stays cool
  camera: {
    fov: 60,
    position: [-70, 1.7, 15.5], // m
    target: [60, 9, -6],
    // a slow drift around that view. It starts from the view itself, so the still picture fades into the same one
    sway: { position: [0.5, 0.15, 0.3], target: [2.5, 1.2, 0], period: [37, 23, 31] }, // m, m, s
  },
  storm: { first: [3, 6], every: [6, 14] }, // s: more often than in the game (RENDER.storm)
} as const;
