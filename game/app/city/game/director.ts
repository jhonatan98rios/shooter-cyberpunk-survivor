import { ENDLESS, HORDE, STARS } from "../config/threat";
import { HELICOPTER } from "../config/helicopter";
import { PATROL } from "../config/patrols";
import { randIn } from "../core/math";
import type { Boost } from "../enemies/enemy";

// Runs the hordes of one run: how many stars, and which enemy comes when. It never looks at the scene: the game
// tells it the time that passed and how many enemies are alive, and it answers with the tiers to spawn.
// Pure, so it is unit tested. Numbers are in config/threat.ts.

// horde counts from 1; time is s since the run began, lastStarTime s since the last star came (0 before)
export type Threat = { stars: number; horde: number; time: number; lastStarTime: number };

const LAST_STAR_HORDE = HORDE.perStar * (STARS.length - 1); // hordes to survive for the last star

const FIRST_PATROL_STAR = Math.min(...PATROL.cars.map((c) => c.fromStar));

export type Director = {
  update: (dt: number, alive: number) => readonly number[]; // tiers (index into ENEMIES) that enter now
  patrol: (alive: number) => readonly number[] | null; // tiers of a crew that should come by car now, null if none. Answer with patrolSent
  patrolSent: (ok: boolean) => void; // it is on its way, instead of as many others; or there was no good place, it is asked for again soon
  helicopter: () => boolean; // one should come now. Answer with helicopterSent
  helicopterSent: () => void; // it is on its way, instead of some others
  helicopterDown: () => void; // it crashed: the next one is on the clock
  threat: () => Threat;
  pick: () => number; // a tier from the current star's mix
  boost: () => Boost; // what enemies entering now have on top of their class
  shooters: () => number; // how many enemies may shoot at once
  reset: () => void;
};

// maxAlive: how many enemies the quality tier can draw.
export function createDirector(maxAlive: number, rng: () => number = Math.random): Director {
  let time = 0;
  let due: number = HORDE.opening; // spawns owed; whole ones enter as soon as there is room
  let patrolT = 0; // s until the next car; it only runs with enough stars
  let helicopterT: number = HELICOPTER.first; // s until the next one; it runs at the last star while there is none
  let inAir = false;
  const out: number[] = [];

  const horde = () => Math.floor(time / HORDE.time);
  const stars = () => Math.min(STARS.length, 1 + Math.floor(horde() / HORDE.perStar));
  const star = () => STARS[stars() - 1];

  // from: the weakest tier it may be
  function pickTier(from = 0): number {
    const mix = star().mix.map((share, i) => (i < from ? 0 : share));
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
      if (stars() >= FIRST_PATROL_STAR) patrolT -= dt;
      if (stars() === STARS.length && !inAir) helicopterT -= dt;
      const room = maxAlive - (stars() >= FIRST_PATROL_STAR && patrolT <= 0 ? PATROL.crew : 0); // a full street would never have places for a crew
      while (due >= 1 && alive + out.length < room) {
        due--;
        out.push(pickTier());
      }
      return out;
    },
    patrol(alive) {
      if (stars() < FIRST_PATROL_STAR || patrolT > 0 || alive + PATROL.crew > maxAlive) return null;
      return Array.from({ length: PATROL.crew }, () => pickTier(1)); // gangers have no police car
    },
    patrolSent(ok) {
      patrolT = ok ? randIn(PATROL.every, rng) : PATROL.retry;
      if (ok) due -= PATROL.crew;
    },
    helicopter: () => !inAir && helicopterT <= 0,
    helicopterSent() {
      inAir = true;
      due -= HELICOPTER.instead;
    },
    helicopterDown() {
      inAir = false;
      helicopterT = randIn(HELICOPTER.every, rng);
    },
    pick: () => pickTier(),
    threat: () => ({ stars: stars(), horde: horde() + 1, time, lastStarTime: Math.max(0, time - LAST_STAR_HORDE * HORDE.time) }),
    boost() {
      const n = Math.max(0, horde() - LAST_STAR_HORDE);
      return { health: ENDLESS.health ** n, damage: ENDLESS.damage ** n };
    },
    shooters: () => star().shooters,
    reset() {
      time = 0;
      due = HORDE.opening;
      patrolT = 0;
      helicopterT = HELICOPTER.first;
      inAir = false;
    },
  };
}
