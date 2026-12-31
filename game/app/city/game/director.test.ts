import { describe, expect, test } from "bun:test";
import { ENEMIES } from "../config/enemies";
import { DRONES } from "../config/drones";
import { HELICOPTER } from "../config/helicopter";
import { BOSS } from "../config/machines";
import { PATROL } from "../config/patrols";
import { DESERT_FOES } from "../config/enemies";
import { ENDLESS, HORDE, STARS, WIN } from "../config/threat";
import { mulberry32 } from "../core/math";
import { createDirector, type Director } from "./director";
import { placesAt } from "./places";

const DT = 1 / 30;
const STAR_TIME = HORDE.time * HORDE.perStar;
const NOBODY = ENEMIES.map(() => 0);
// Runs for `s` seconds with the same people on the street all the time, nobody by default; returns how many of each
// tier came.
const run = (d: Director, s: number, alive = NOBODY) => {
  const n = ENEMIES.map(() => 0);
  for (let i = 0; i < Math.round(s / DT); i++) for (const t of d.update(DT, alive)) n[t]++;
  return n;
};
const sum = (n: readonly number[]) => n.reduce((a, b) => a + b, 0);

describe("star table", () => {
  test("each star is harder than the one before", () => {
    const hpPerMinute = STARS.map((s, star) => s.perMinute * placesAt(star + 1).reduce((hp, n, i) => hp + (n / s.maxAlive) * ENEMIES[i].health, 0));
    for (let i = 1; i < STARS.length; i++) {
      expect(hpPerMinute[i]).toBeGreaterThan(hpPerMinute[i - 1]);
      expect(STARS[i].shooters).toBeGreaterThanOrEqual(STARS[i - 1].shooters);
    }
  });
  test("a horde averages the star's rate", () => {
    const { at, rate } = HORDE.peak;
    expect((at * HORDE.calmRate + (HORDE.time - at) * rate) / HORDE.time).toBeCloseTo(1);
  });
});

describe("director", () => {
  test("a run opens with 1 star, horde 1 and somebody on the way", () => {
    const d = createDirector(mulberry32(1));
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0, won: false });
    expect(d.update(DT, NOBODY).length).toBe(HORDE.opening);
  });
  test("two hordes survived give a star, up to five", () => {
    const d = createDirector(mulberry32(1));
    const seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      run(d, STAR_TIME / 2);
      seen.push(d.threat().stars);
      run(d, STAR_TIME / 2);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 5, 5]);
  });
  test("a star brings about its rate and only its tiers", () => {
    const d = createDirector(mulberry32(2));
    for (const [i, s] of STARS.entries()) {
      const n = run(d, STAR_TIME - DT);
      expect(Math.abs(sum(n) - (s.perMinute * STAR_TIME) / 60)).toBeLessThanOrEqual(HORDE.opening + 2);
      run(d, DT);
      placesAt(i + 1).forEach((places, tier) => {
        if (places === 0) expect(n[tier]).toBeLessThanOrEqual(0);
        else expect(n[tier]).toBeGreaterThan(0);
      });
    }
  });
  test("the end of a horde brings more than its start", () => {
    const d = createDirector(mulberry32(3));
    run(d, 1); // the opening
    const early = sum(run(d, 14));
    run(d, HORDE.peak.at - 15);
    expect(sum(run(d, 15))).toBeGreaterThan(early * 1.5);
  });
  test("a full street gets nobody, and a place that gets free is taken at the star's pace", () => {
    const d = createDirector(mulberry32(4));
    const full = placesAt(1);
    expect(sum(run(d, HORDE.peak.at / 2, full))).toBe(0); // the rest is still before the peak
    const oneLess = full.map((n, tier) => (tier === 0 ? n - 1 : n));
    const wait = 60 / (STARS[0].perMinute * HORDE.calmRate);
    expect(sum(run(d, wait - 0.2, oneLess))).toBe(0);
    expect(d.update(0.3, oneLess)).toEqual([0]); // room for one
  });
  test("a tier that has all its places taken gets nobody, the others still do", () => {
    const d = createDirector(mulberry32(14));
    run(d, STAR_TIME * 2 + 1);
    const n = run(d, 40, placesAt(3).map((places, tier) => (tier === 1 ? 0 : places)));
    expect(n[1]).toBeGreaterThan(0);
    expect(sum(n)).toBe(n[1]);
  });
  test("never more alive than the star allows, of any tier, whatever the player kills", () => {
    const rng = mulberry32(15);
    const d = createDirector(mulberry32(16));
    const alive = [...NOBODY];
    const most = STARS.map(() => 0);
    for (let t = 0; t < STAR_TIME * 6; t += DT) {
      for (const tier of d.update(DT, alive)) {
        alive[tier]++;
        expect(alive[tier]).toBeLessThanOrEqual(placesAt(d.threat().stars)[tier]);
      }
      const { stars } = d.threat();
      expect(sum(alive)).toBeLessThanOrEqual(STARS[stars - 1].maxAlive);
      most[stars - 1] = Math.max(most[stars - 1], sum(alive));
      const tier = Math.floor(rng() * alive.length);
      if (rng() < DT / 4 && alive[tier] > 0) alive[tier]--;
    }
    expect(most).toEqual(STARS.map((s) => s.maxAlive));
  });
  test("a stronger one may come instead of one left behind, on a free place of his tier", () => {
    const d = createDirector(mulberry32(19));
    run(d, STAR_TIME * 2 + 1);
    expect(d.relief(0, placesAt(3))).toBeNull(); // they are all taken
    expect(d.relief(0, [7, 5, 2, 0, 0])).toBe(2);
    expect(d.relief(1, [7, 4, 3, 0, 0])).toBeNull(); // only his own tier has one
    expect(d.relief(0, [10, 5, 0, 0, 0])).toBe(2); // a full street: he makes room himself
  });
  test("enemies grow only at the last star, by the same step every horde, without end", () => {
    const d = createDirector(mulberry32(6));
    run(d, STAR_TIME * (STARS.length - 1) + 1);
    expect(d.boost()).toEqual({ health: 1, damage: 1 });
    expect(d.threat().lastStarTime).toBeCloseTo(1, 1);
    for (let n = 1; n <= 12; n++) {
      run(d, HORDE.time);
      expect(d.boost().health).toBeCloseTo(ENDLESS.health ** n);
      expect(d.boost().damage).toBeCloseTo(ENDLESS.damage ** n);
    }
  });
  test("reset starts a new run", () => {
    const d = createDirector(mulberry32(5));
    run(d, STAR_TIME * STARS.length);
    d.reset();
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0, won: false });
  });
});

describe("police cars", () => {
  test("none with one star; from the second on, a crew without the weakest class", () => {
    const d = createDirector(mulberry32(7));
    run(d, STAR_TIME - 1);
    expect(d.patrol()).toBeNull();
    run(d, 2);
    const crew = d.patrol()!;
    expect(crew.length).toBe(PATROL.crew);
    for (const t of crew) expect(t).toBe(1); // the mix of two stars has only troopers besides
  });
  test("where the gangs have the first two tiers, none before the third star, and no gangster in it", () => {
    const d = createDirector(mulberry32(9), 2);
    run(d, 2 * STAR_TIME - 1);
    expect(d.patrol()).toBeNull();
    run(d, 2);
    for (const t of d.patrol()!) expect(t).toBe(2);
  });
  test("the next one takes its time, a failed one is tried again soon", () => {
    const d = createDirector(mulberry32(8));
    run(d, STAR_TIME + 1);
    d.patrolSent(false);
    expect(d.patrol()).toBeNull();
    run(d, PATROL.retry + 0.1);
    expect(d.patrol()).not.toBeNull();
    d.patrolSent(true);
    run(d, PATROL.every[0] - 1);
    expect(d.patrol()).toBeNull();
    run(d, PATROL.every[1] - PATROL.every[0] + 2);
    expect(d.patrol()).not.toBeNull();
  });
  test("the crew comes on top of a full street, and nobody else until it is below its limit again", () => {
    const d = createDirector(mulberry32(10));
    const full = placesAt(2);
    run(d, STAR_TIME + 1, full);
    const alive = [...full];
    for (const tier of d.patrol()!) alive[tier]++;
    d.patrolSent(true);
    expect(sum(alive)).toBe(STARS[1].maxAlive + PATROL.crew);
    expect(sum(run(d, 20, alive))).toBe(0);
    alive[0] -= PATROL.crew; // still full, though the weakest class has places
    expect(sum(run(d, 20, alive))).toBe(0);
    alive[0]--;
    const n = run(d, 5, alive);
    expect(n[0]).toBeGreaterThan(0);
    expect(sum(n)).toBe(n[0]); // the crew has the places of the troopers
  });
});

describe("winning", () => {
  test("after enough hordes at the last star, and it stays won until a new run", () => {
    const d = createDirector(mulberry32(21));
    run(d, STAR_TIME * (STARS.length - 1) + WIN.hordes * HORDE.time - 1);
    expect(d.threat()).toMatchObject({ stars: STARS.length, won: false });
    run(d, 2);
    expect(d.threat().won).toBe(true);
    run(d, HORDE.time * 3);
    expect(d.threat().won).toBe(true);
    d.reset();
    expect(d.threat().won).toBe(false);
  });
});

describe("the helicopter", () => {
  const LAST = STAR_TIME * (STARS.length - 1);
  test("comes a while after the last star, one at a time, and again some time after it crashed", () => {
    const d = createDirector(mulberry32(11));
    run(d, LAST + HELICOPTER.first - 1);
    expect(d.helicopter()).toBe(false);
    run(d, 2);
    expect(d.helicopter()).toBe(true);
    d.helicopterSent();
    run(d, 200);
    expect(d.helicopter()).toBe(false);
    d.helicopterDown();
    run(d, HELICOPTER.every[0] - 1);
    expect(d.helicopter()).toBe(false);
    run(d, HELICOPTER.every[1] - HELICOPTER.every[0] + 2);
    expect(d.helicopter()).toBe(true);
  });
  test("it comes instead of some others", () => {
    const [a, b] = [createDirector(mulberry32(12)), createDirector(mulberry32(12))];
    run(a, LAST + 30);
    run(b, LAST + 30);
    a.helicopterSent();
    expect(sum(run(b, 20)) - sum(run(a, 20))).toBe(HELICOPTER.instead);
  });
  test("a new run starts without one", () => {
    const d = createDirector(mulberry32(13));
    run(d, LAST + HELICOPTER.first + 1);
    d.helicopterSent();
    d.reset();
    run(d, LAST + HELICOPTER.first + 1);
    expect(d.helicopter()).toBe(true);
  });
});

describe("the drones", () => {
  const START = STAR_TIME * (DRONES.fromStar - 1);
  test("come in groups from their star on, with a pause between them", () => {
    const d = createDirector(mulberry32(14));
    run(d, START + DRONES.first - 1);
    expect(d.drones(0)).toBe(0);
    run(d, 2);
    const n = d.drones(0);
    expect(n).toBeGreaterThanOrEqual(DRONES.group[0]);
    expect(n).toBeLessThanOrEqual(DRONES.group[1]);
    expect(d.drones(n)).toBe(0);
    run(d, DRONES.every[0] - 1);
    expect(d.drones(n)).toBe(0);
    run(d, DRONES.every[1] - DRONES.every[0] + 2);
    expect(d.drones(DRONES.maxAlive)).toBe(0); // all alive: the next one waits for a free place
    expect(d.drones(DRONES.maxAlive - 1)).toBe(1);
  });
});

describe("the director of the desert", () => {
  const desert = (seed: number) => createDirector(mulberry32(seed), 5, false, { closed: [2, 4], boss: true, rows: DESERT_FOES.places, table: DESERT_FOES.stars });
  test("each tier comes from its star on, and nobody of a tier that is closed", () => {
    const d = desert(31);
    for (let star = 1; star <= STARS.length; star++) {
      const n = run(d, STAR_TIME - 1);
      [0, 1, 2, 3, 4].forEach((tier) => expect(n[tier] > 0).toBe(tier < star && tier !== 2 && tier !== 4));
      run(d, 1);
    }
  });
  test("never more of a tier alive than the star has places for", () => {
    const d = desert(33);
    const alive = [0, 0, 0, 0, 0];
    for (let t = 0; t < STAR_TIME * STARS.length - 1; t += 0.5) {
      for (const tier of d.update(0.5, alive)) alive[tier]++;
      const row = DESERT_FOES.places![d.threat().stars - 1];
      alive.forEach((n, tier) => expect(n).toBeLessThanOrEqual(Math.max(row[tier], ...DESERT_FOES.places!.slice(0, d.threat().stars).map((r) => r[tier]))));
    }
    expect(alive[3]).toBeGreaterThan(5);
  });
  test("the boss comes once at the last star, and only its end wins", () => {
    const d = desert(32);
    run(d, STAR_TIME * (STARS.length - 1) - 1);
    expect(d.boss()).toBe(false);
    run(d, BOSS.first + 2);
    expect(d.boss()).toBe(true);
    d.bossSent();
    run(d, HORDE.time * WIN.hordes * 2);
    expect(d.boss()).toBe(false);
    expect(d.threat().won).toBe(false);
    d.bossDown();
    expect(d.threat().won).toBe(true);
    expect(d.boss()).toBe(false);
    run(d, BOSS.again + 1);
    expect(d.boss()).toBe(true); // for whoever fights on
    d.reset();
    expect(d.threat().won).toBe(false);
  });
});

test("a map can make its enemies tougher with every star; the boss keeps its own numbers", () => {
  const { boost } = DESERT_FOES;
  const d = createDirector(mulberry32(3), 5, false, { closed: [4], boss: true, boost });
  for (let star = 0; star < STARS.length; star++) {
    expect(d.threat().stars).toBe(star + 1);
    expect(d.boost()).toEqual(boost![star]);
    expect(d.bossBoost()).toEqual({ health: 1, damage: 1 });
    if (star) expect(boost![star].health > boost![star - 1].health && boost![star].damage > boost![star - 1].damage).toBe(true);
    for (let t = 0; t < HORDE.perStar * HORDE.time; t += 0.5) d.update(0.5, [99, 0, 0, 0, 0]);
  }
});
