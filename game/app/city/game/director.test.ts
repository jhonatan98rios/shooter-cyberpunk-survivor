import { describe, expect, test } from "bun:test";
import { ENEMIES } from "../config/enemies";
import { HELICOPTER } from "../config/helicopter";
import { PATROL } from "../config/patrols";
import { ENDLESS, HORDE, STARS } from "../config/threat";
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
// The same where no police car ever finds a way to the player: a car that is due would keep places for its crew.
const noCar = (d: Director, alive: readonly number[]) => {
  if (d.patrol(alive)) d.patrolSent(false);
};
const runOnFoot = (d: Director, s: number, alive = NOBODY) => {
  const n = ENEMIES.map(() => 0);
  for (let i = 0; i < Math.round(s / DT); i++) {
    noCar(d, alive);
    for (const t of d.update(DT, alive)) n[t]++;
  }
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
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0 });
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
      const n = runOnFoot(d, STAR_TIME - DT);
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
    expect(sum(run(d, 20, full))).toBe(0);
    const oneLess = full.map((n, tier) => (tier === 0 ? n - 1 : n));
    const wait = 60 / (STARS[0].perMinute * HORDE.calmRate);
    expect(sum(run(d, wait - 0.2, oneLess))).toBe(0);
    expect(d.update(0.3, oneLess)).toEqual([0]); // room for one
  });
  test("a tier that has all its places taken gets nobody, the others still do", () => {
    const d = createDirector(mulberry32(14));
    run(d, STAR_TIME * 2 + 1);
    const n = runOnFoot(d, 40, placesAt(3).map((places, tier) => (tier === 1 ? 0 : places)));
    expect(n[1]).toBeGreaterThan(0);
    expect(sum(n)).toBe(n[1]);
  });
  test("never more alive than the star allows, of any tier, whatever the player kills", () => {
    const rng = mulberry32(15);
    const d = createDirector(mulberry32(16));
    const alive = [...NOBODY];
    const most = STARS.map(() => 0);
    for (let t = 0; t < STAR_TIME * 6; t += DT) {
      noCar(d, alive);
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
    d.patrolSent(true);
    expect(d.relief(0, placesAt(3))).toBeNull(); // they are all taken
    expect(d.relief(0, [7, 5, 2, 0, 0])).toBe(2);
    expect(d.relief(1, [7, 4, 3, 0, 0])).toBeNull(); // only his own tier has one
    expect(d.relief(0, [10, 5, 0, 0, 0])).toBe(2); // a full street: he makes room himself
    run(d, PATROL.every[1]);
    expect(d.relief(0, [7, 5, 2, 0, 0])).toBeNull(); // a car is due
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
    run(d, 400);
    d.reset();
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0 });
  });
});

describe("police cars", () => {
  test("none with one star; from the second on, a crew without gangers", () => {
    const d = createDirector(mulberry32(7));
    run(d, STAR_TIME - 1);
    expect(d.patrol(NOBODY)).toBeNull();
    run(d, 2);
    const crew = d.patrol(NOBODY)!;
    expect(crew.length).toBe(PATROL.crew);
    for (const t of crew) expect(t).toBe(1); // the mix of two stars has only officers besides
  });
  test("the next one takes its time, a failed one is tried again soon", () => {
    const d = createDirector(mulberry32(8));
    run(d, STAR_TIME + 1);
    d.patrolSent(false);
    expect(d.patrol(NOBODY)).toBeNull();
    run(d, PATROL.retry + 0.1);
    expect(d.patrol(NOBODY)).not.toBeNull();
    d.patrolSent(true);
    run(d, PATROL.every[0] - 1);
    expect(d.patrol(NOBODY)).toBeNull();
    run(d, PATROL.every[1] - PATROL.every[0] + 2);
    expect(d.patrol(NOBODY)).not.toBeNull();
  });
  test("cars keep coming at every star while the player clears the street slowly", () => {
    const rng = mulberry32(17);
    const d = createDirector(mulberry32(18));
    const alive = [...NOBODY];
    const cars = STARS.map(() => 0);
    for (let t = 0; t < STAR_TIME * STARS.length; t += DT) {
      const { stars } = d.threat();
      const crew = d.patrol(alive);
      if (crew) {
        d.patrolSent(true);
        cars[stars - 1]++;
        for (const tier of crew) alive[tier]++;
      }
      for (const tier of d.update(DT, alive)) alive[tier]++;
      placesAt(stars).forEach((n, tier) => expect(alive[tier] <= n || tier < stars - 2).toBe(true));
      // one kill every 3 s, anybody
      if (rng() < DT / 3) {
        let r = rng() * sum(alive);
        const tier = alive.findIndex((n) => (r -= n) < 0);
        if (tier >= 0) alive[tier]--;
      }
    }
    expect(cars[0]).toBe(0);
    for (const n of cars.slice(1)) expect(n).toBeGreaterThanOrEqual(1);
  });
  test("they come instead of others, not on top of them", () => {
    const [a, b] = [createDirector(mulberry32(9)), createDirector(mulberry32(9))];
    run(a, STAR_TIME + 1);
    run(b, STAR_TIME + 1);
    a.patrolSent(true);
    expect(sum(run(b, 20)) - sum(run(a, 20))).toBe(PATROL.crew);
  });
  test("the crew needs places of its own, and they stay free for a car that is due", () => {
    const d = createDirector(mulberry32(10));
    run(d, STAR_TIME + 1);
    const n = run(d, 20, [0, 1, 0, 0, 0]);
    expect(n[0]).toBeGreaterThan(0);
    expect(sum(n)).toBe(n[0]);
    expect(d.patrol([0, 1, 0, 0, 0])).toBeNull();
    expect(d.patrol([7, 0, 0, 0, 0])).toEqual([1, 1, 1]);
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
