import { HORDE, STARS } from "../config/threat";

// Runs the hordes of one run: how many stars, and which enemy comes when. It never looks at the scene: the game
// tells it the time that passed and how many enemies are alive, and it answers with the tiers to spawn.
// Pure, so it is unit tested. Numbers are in config/threat.ts.

export type Threat = { stars: number; horde: number; time: number }; // horde counts from 1; time is s since the run began

export type Director = {
  update: (dt: number, alive: number) => readonly number[]; // tiers (index into ENEMIES) that enter now
  threat: () => Threat;
  shooters: () => number; // how many enemies may shoot at once
  reset: () => void;
};

// maxAlive: how many enemies the quality tier can draw.
export function createDirector(maxAlive: number, rng: () => number = Math.random): Director {
  let time = 0;
  let due: number = HORDE.opening; // spawns owed; whole ones enter as soon as there is room
  const out: number[] = [];

  const horde = () => Math.floor(time / HORDE.time);
  const stars = () => Math.min(STARS.length, 1 + Math.floor(horde() / HORDE.perStar));
  const star = () => STARS[stars() - 1];

  function pickTier(): number {
    const { mix } = star();
    let r = rng() * mix.reduce((a, b) => a + b, 0);
    for (let i = 0; i < mix.length; i++) if ((r -= mix[i]) < 0) return i;
    return 0;
  }

  return {
    update(dt, alive) {
      time += dt;
      const rate = (star().perMinute / 60) * (time % HORDE.time >= HORDE.peak.at ? HORDE.peak.rate : HORDE.calmRate);
      due = Math.min(HORDE.backlog, due + rate * dt);
      out.length = 0;
      while (due >= 1 && alive + out.length < maxAlive) {
        due--;
        out.push(pickTier());
      }
      return out;
    },
    threat: () => ({ stars: stars(), horde: horde() + 1, time }),
    shooters: () => star().shooters,
    reset() {
      time = 0;
      due = HORDE.opening;
    },
  };
}
