import { ENDLESS, HORDE, STARS, WIN, type Star } from "../config/threat";
import { DRONES } from "../config/drones";
import { HELICOPTER } from "../config/helicopter";
import { BOSS } from "../config/machines";
import { PATROL } from "../config/patrols";
import { rand, randIn } from "../core/math";
import type { Boost } from "../enemies/enemy";
import { placesAt } from "./places";

// Runs the hordes of one run: how many stars, and which enemy comes when. It never looks at the scene: the game
// tells it the time that passed and how many enemies of each tier are alive, and it answers with the tiers to spawn.
// Each tier has a number of places on the street (places.ts); nobody comes while there is none free. Only the crew of
// a police car, the helicopter and the drones come on top of that.
// Pure, so it is unit tested. Numbers are in config/threat.ts.

// horde counts from 1; time is s since the run began, lastStarTime s since the last star came (0 before).
// won: he has survived long enough at the last star, or brought down the boss where there is one
export type Threat = { stars: number; horde: number; time: number; lastStarTime: number; won: boolean };

const LAST_STAR_HORDE = HORDE.perStar * (STARS.length - 1); // hordes to survive for the last star

// How many are alive of each tier (index into Foes.tiers), the ones still in a police car included.
export type Alive = readonly number[];

const sum = (n: readonly number[]) => n.reduce((a, b) => a + b, 0);

export type Director = {
  update: (dt: number, alive: Alive) => readonly number[]; // tiers (index into Foes.tiers) that enter now
  patrol: () => readonly number[] | null; // tiers of a crew that should come by car now, null if none. Answer with patrolSent
  patrolSent: (ok: boolean) => void; // it is on its way; or there was no good place, it is asked for again soon
  helicopter: () => boolean; // one should come now. Answer with helicopterSent
  helicopterSent: () => void; // it is on its way, instead of some others
  helicopterDown: () => void; // it crashed: the next one is on the clock
  drones: (flying: number) => number; // how many come now, 0 most of the time. flying: how many there are
  boss: () => boolean; // it should come now. Answer with bossSent
  bossSent: () => void;
  bossDown: () => void; // he has won
  threat: () => Threat;
  relief: (tier: number, alive: Alive) => number | null; // a stronger tier with a free place for one of this tier who leaves, null if there is none
  boost: () => Boost; // what enemies entering now have on top of their class
  bossBoost: () => Boost; // the same for the boss: its own numbers are made for the last star
  shooters: () => number; // how many enemies may shoot at once
  reset: () => void;
};

// crewFrom: the weakest tier that comes by car, none if there is no such tier. helicopter: does it come? (config/enemies.ts Foes)
// closed: tiers without anybody. rows: the places of each tier by star, where the map has its own. boss: is there one? table, base, boost: of the map (config/enemies.ts Foes)
export function createDirector(rng: () => number = Math.random, crewFrom = 1, helicopter = true, { closed = [], rows, boss = false, table = STARS, base = { health: 1, damage: 1 }, boost }: { closed?: readonly number[]; rows?: readonly (readonly number[])[]; boss?: boolean; table?: readonly Star[]; base?: Boost; boost?: readonly Boost[] } = {}): Director {
  const places = (stars: number) => (rows?.[stars - 1] ?? placesAt(stars, table)).map((n, tier) => (closed.includes(tier) ? 0 : n));
  const firstPatrolStar = Math.max(Math.min(...PATROL.cars.map((c) => c.fromStar)), crewFrom + 1); // star N brings tier N
  let time = 0;
  let due: number = HORDE.opening; // spawns owed; whole ones enter
  let patrolT = 0; // s until the next car; it only runs with enough stars
  let helicopterT: number = HELICOPTER.first; // s until the next one; it runs at the last star while there is none
  let inAir = false;
  let bossT: number = BOSS.first; // s until it comes; it runs at the last star while it is not there
  let bossHere = false;
  let bossBeaten = false;
  let dronesT: number = DRONES.first; // s until the next group; it runs from their star on

  const horde = () => Math.floor(time / HORDE.time);
  const stars = () => Math.min(STARS.length, 1 + Math.floor(horde() / HORDE.perStar));
  const star = () => table[stars() - 1];

  function endless(): Boost {
    const n = Math.max(0, horde() - LAST_STAR_HORDE);
    return { health: ENDLESS.health ** n, damage: ENDLESS.damage ** n };
  }

  const full = (alive: Alive) => sum(alive) >= star().maxAlive;

  // One of these places, each as likely as the others: its tier. Null if there is none.
  function draw(open: readonly number[]): number | null {
    let r = rng() * sum(open);
    for (let tier = 0; tier < open.length; tier++) if ((r -= open[tier]) < 0) return tier;
    return null;
  }

  // A tier for one more, from the free places. from: the weakest tier it may be.
  function pickTier(alive: Alive, from = 0): number | null {
    // also full with free places left: after a police car, or when a new star has fewer places for a weak tier
    if (full(alive)) return null;
    return draw(places(stars()).map((n, tier) => (tier < from ? 0 : Math.max(0, n - alive[tier]))));
  }

  return {
    update(dt, alive) {
      time += dt;
      const rate = (star().perMinute / 60) * (time % HORDE.time >= HORDE.peak.at ? HORDE.peak.rate : HORDE.calmRate);
      // on a full street the clock stands still, so a place that gets free is not taken at once
      due = full(alive) ? Math.min(due, 0) : due + rate * dt;
      if (stars() >= firstPatrolStar) patrolT -= dt;
      if (stars() === STARS.length && !inAir) helicopterT -= dt;
      if (boss && stars() === STARS.length && !bossHere) bossT -= dt;
      if (stars() >= DRONES.fromStar) dronesT -= dt;
      const now = [...alive];
      const tiers: number[] = [];
      for (let tier; due >= 1 && (tier = pickTier(now)) !== null; due--) {
        now[tier]++;
        tiers.push(tier);
      }
      return tiers;
    },
    patrol() {
      if (stars() < firstPatrolStar || patrolT > 0) return null;
      const police = places(stars()).map((n, tier) => (tier < crewFrom ? 0 : n)); // the others come on foot only
      return Array.from({ length: PATROL.crew }, () => draw(police)!);
    },
    patrolSent(ok) {
      patrolT = ok ? randIn(PATROL.every, rng) : PATROL.retry;
    },
    helicopter: () => helicopter && !inAir && helicopterT <= 0,
    helicopterSent() {
      inAir = true;
      due -= HELICOPTER.instead;
    },
    helicopterDown() {
      inAir = false;
      helicopterT = randIn(HELICOPTER.every, rng);
    },
    boss: () => boss && !bossHere && bossT <= 0,
    bossSent() {
      bossHere = true;
    },
    bossDown() {
      bossHere = false;
      bossBeaten = true;
      bossT = BOSS.again;
    },
    drones(flying) {
      if (dronesT > 0) return 0;
      const n = Math.min(Math.floor(rand(DRONES.group[0], DRONES.group[1] + 1, rng)), DRONES.maxAlive - flying);
      if (n > 0) dronesT = randIn(DRONES.every, rng); // with all of them alive it waits for a free place
      return Math.max(0, n);
    },
    relief(tier, alive) {
      return pickTier(alive.map((n, i) => (i === tier ? n - 1 : n)), tier + 1);
    },
    threat: () => ({ stars: stars(), horde: horde() + 1, time, lastStarTime: Math.max(0, time - LAST_STAR_HORDE * HORDE.time), won: boss ? bossBeaten : horde() >= LAST_STAR_HORDE + WIN.hordes }),
    boost() {
      const more = boost?.[stars() - 1];
      const { health, damage } = endless();
      return { health: health * base.health * (more?.health ?? 1), damage: damage * base.damage * (more?.damage ?? 1) };
    },
    bossBoost: endless,
    shooters: () => star().shooters,
    reset() {
      time = 0;
      due = HORDE.opening;
      patrolT = 0;
      helicopterT = HELICOPTER.first;
      inAir = false;
      bossT = BOSS.first;
      bossHere = bossBeaten = false;
      dronesT = DRONES.first;
    },
  };
}
