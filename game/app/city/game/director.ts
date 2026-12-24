import { ENDLESS, HORDE, STARS } from "../config/threat";
import { HELICOPTER } from "../config/helicopter";
import { PATROL } from "../config/patrols";
import { randIn } from "../core/math";
import type { Boost } from "../enemies/enemy";
import { placesAt } from "./places";

// Runs the hordes of one run: how many stars, and which enemy comes when. It never looks at the scene: the game
// tells it the time that passed and how many enemies of each tier are alive, and it answers with the tiers to spawn.
// Each tier has a number of places on the street (places.ts); nobody comes while there is none free.
// Pure, so it is unit tested. Numbers are in config/threat.ts.

// horde counts from 1; time is s since the run began, lastStarTime s since the last star came (0 before)
export type Threat = { stars: number; horde: number; time: number; lastStarTime: number };

const LAST_STAR_HORDE = HORDE.perStar * (STARS.length - 1); // hordes to survive for the last star

// How many are alive of each tier (index into ENEMIES), the ones still in a police car included.
export type Alive = readonly number[];

const sum = (n: readonly number[]) => n.reduce((a, b) => a + b, 0);

const FIRST_PATROL_STAR = Math.min(...PATROL.cars.map((c) => c.fromStar));

export type Director = {
  update: (dt: number, alive: Alive) => readonly number[]; // tiers (index into ENEMIES) that enter now
  patrol: (alive: Alive) => readonly number[] | null; // tiers of a crew that should come by car now, null if none. Answer with patrolSent
  patrolSent: (ok: boolean) => void; // it is on its way, instead of as many others; or there was no good place, it is asked for again soon
  helicopter: () => boolean; // one should come now. Answer with helicopterSent
  helicopterSent: () => void; // it is on its way, instead of some others
  helicopterDown: () => void; // it crashed: the next one is on the clock
  threat: () => Threat;
  relief: (tier: number, alive: Alive) => number | null; // a stronger tier with a free place for one of this tier who leaves, null if there is none
  boost: () => Boost; // what enemies entering now have on top of their class
  shooters: () => number; // how many enemies may shoot at once
  reset: () => void;
};

export function createDirector(rng: () => number = Math.random): Director {
  let time = 0;
  let due: number = HORDE.opening; // spawns owed; whole ones enter
  let patrolT = 0; // s until the next car; it only runs with enough stars
  let helicopterT: number = HELICOPTER.first; // s until the next one; it runs at the last star while there is none
  let inAir = false;

  const horde = () => Math.floor(time / HORDE.time);
  const stars = () => Math.min(STARS.length, 1 + Math.floor(horde() / HORDE.perStar));
  const star = () => STARS[stars() - 1];

  const full = (alive: Alive) => sum(alive) >= star().maxAlive;

  // A car is due: the places its crew can have wait for it, or there would hardly ever be enough of them at once.
  const crewDue = () => stars() >= FIRST_PATROL_STAR && patrolT <= 0;
  const GANGERS = 0; // the only tier without a police car

  // A tier for one more, from the free places: each is as likely as the others. Null if there is none.
  // from, to: the weakest and the strongest tier it may be.
  function pickTier(alive: Alive, from = 0, to = STARS.length - 1): number | null {
    // a new star may have fewer places for a weak tier than there are of it: they still fill the street
    if (full(alive)) return null;
    const free = placesAt(stars()).map((n, tier) => (tier < from || tier > to ? 0 : Math.max(0, n - alive[tier])));
    let r = rng() * sum(free);
    for (let tier = 0; tier < free.length; tier++) if ((r -= free[tier]) < 0) return tier;
    return null;
  }

  // Up to n of them, each on a place of his own.
  function pickTiers(n: number, alive: Alive, from?: number, to?: number): number[] {
    const now = [...alive];
    const tiers: number[] = [];
    for (let tier; tiers.length < n && (tier = pickTier(now, from, to)) !== null; now[tier]++) tiers.push(tier);
    return tiers;
  }

  return {
    update(dt, alive) {
      time += dt;
      const rate = (star().perMinute / 60) * (time % HORDE.time >= HORDE.peak.at ? HORDE.peak.rate : HORDE.calmRate);
      // on a full street the clock stands still, so a place that gets free is not taken at once
      due = full(alive) ? Math.min(due, 0) : due + rate * dt;
      if (stars() >= FIRST_PATROL_STAR) patrolT -= dt;
      if (stars() === STARS.length && !inAir) helicopterT -= dt;
      const n = Math.max(0, Math.floor(due));
      const tiers = pickTiers(n, alive, 0, crewDue() ? GANGERS : undefined);
      due = tiers.length < n ? 0 : due - n; // who finds no place does not wait for one
      return tiers;
    },
    patrol(alive) {
      if (!crewDue()) return null;
      const crew = pickTiers(PATROL.crew, alive, GANGERS + 1);
      return crew.length === PATROL.crew ? crew : null;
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
    relief(tier, alive) {
      if (crewDue()) return null; // the free places are the crew's
      return pickTier(alive.map((n, i) => (i === tier ? n - 1 : n)), tier + 1);
    },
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
