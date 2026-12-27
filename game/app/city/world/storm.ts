import { RENDER } from "../config/render";
import { randIn } from "../core/math";

// When and where lightning goes off inside the clouds, and when its thunder arrives. No Three.js and no sound here:
// world/lightning.ts draws it, world/weather-sounds.ts plays it. Numbers in config/render.ts (RENDER.storm).

export type Flash = {
  turn: number; // rad, to the side of where the player looks: the city hides most of the sky, elsewhere nobody would see it
  height: number; // rad above the horizon
  size: number; // 1 is normal
  tilt: number; // rad
  cloud: [number, number]; // which part of the clouds it shows, 0..1
  far: number; // 0 near, 1 far: thunder comes later and duller
};

export type StormEvents = { flash: Flash | null; thunder: Flash | null };

export type StormTiming = { first: readonly [number, number]; every: readonly [number, number] }; // s

// update: call it with the time played, so a pause holds the storm too.
// timing: the main menu has its own, with more lightning (config/menu.ts).
export function createStorm(rng: () => number = Math.random, timing: StormTiming = RENDER.storm) {
  const S = RENDER.storm;
  let wait = randIn(timing.first, rng);
  let rolling: { in: number; from: Flash }[] = [];

  const strike = (): Flash => {
    const flash: Flash = {
      turn: randIn([-S.spread, S.spread], rng),
      height: randIn(S.height, rng),
      size: randIn(S.size, rng),
      tilt: randIn([-S.tilt, S.tilt], rng),
      cloud: [rng(), rng()],
      far: rng(),
    };
    rolling.push({ in: S.delay[0] + (S.delay[1] - S.delay[0]) * flash.far, from: flash });
    return flash;
  };

  return {
    strike, // one now, for tests
    update(dt: number): StormEvents {
      const events: StormEvents = { flash: null, thunder: null };
      for (const r of rolling) if ((r.in -= dt) <= 0) events.thunder = r.from;
      rolling = rolling.filter((r) => r.in > 0);
      if ((wait -= dt) <= 0) {
        wait = randIn(timing.every, rng);
        events.flash = strike();
      }
      return events;
    },
  };
}
