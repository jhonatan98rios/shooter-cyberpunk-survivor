import { describe, expect, test } from "bun:test";
import { ENEMIES } from "../config/enemies";
import { HELICOPTER } from "../config/helicopter";
import { PATROL } from "../config/patrols";
import { ENDLESS, HORDE, STARS } from "../config/threat";
import { mulberry32 } from "../core/math";
import { createDirector, type Director } from "./director";

const DT = 1 / 30;
const STAR_TIME = HORDE.time * HORDE.perStar;
// Runs for `s` seconds with nobody staying alive; returns how many of each tier came.
const run = (d: Director, s: number, alive = 0) => {
  const n = ENEMIES.map(() => 0);
  for (let i = 0; i < Math.round(s / DT); i++) for (const t of d.update(DT, alive)) n[t]++;
  return n;
};
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

describe("star table", () => {
  test("every mix covers all tiers and adds up to 100", () => {
    for (const s of STARS) {
      expect(s.mix.length).toBe(ENEMIES.length);
      expect(sum([...s.mix])).toBe(100);
    }
  });
  test("each star is harder than the one before", () => {
    const hpPerMinute = STARS.map((s) => s.perMinute * s.mix.reduce((hp, share, i) => hp + (share / 100) * ENEMIES[i].health, 0));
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
    const d = createDirector(32, mulberry32(1));
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0 });
    expect(d.update(DT, 0).length).toBe(HORDE.opening);
  });
  test("two hordes survived give a star, up to five", () => {
    const d = createDirector(32, mulberry32(1));
    const seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      run(d, STAR_TIME / 2);
      seen.push(d.threat().stars);
      run(d, STAR_TIME / 2);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 5, 5]);
  });
  test("a star brings about its rate and only its tiers", () => {
    const d = createDirector(32, mulberry32(2));
    for (const s of STARS) {
      const n = run(d, STAR_TIME - DT);
      expect(Math.abs(sum(n) - (s.perMinute * STAR_TIME) / 60)).toBeLessThanOrEqual(HORDE.opening + 2);
      run(d, DT);
      s.mix.forEach((share, tier) => {
        if (share === 0) expect(n[tier]).toBeLessThanOrEqual(0);
        else expect(n[tier]).toBeGreaterThan(0);
      });
    }
  });
  test("the end of a horde brings more than its start", () => {
    const d = createDirector(32, mulberry32(3));
    run(d, 1); // the opening
    const early = sum(run(d, 14));
    run(d, HORDE.peak.at - 15);
    expect(sum(run(d, 15))).toBeGreaterThan(early * 1.5);
  });
  test("a full street gets nobody, and what waited comes in a small batch, not all at once", () => {
    const d = createDirector(12, mulberry32(4));
    expect(sum(run(d, 60, 12))).toBe(0);
    expect(d.update(DT, 0).length).toBeLessThanOrEqual(HORDE.backlog);
    const e = createDirector(12, mulberry32(4));
    expect(e.update(DT, 11).length).toBe(1); // room for one
  });
  test("enemies grow only at the last star, by the same step every horde, without end", () => {
    const d = createDirector(32, mulberry32(6));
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
    const d = createDirector(32, mulberry32(5));
    run(d, 400);
    d.reset();
    expect(d.threat()).toEqual({ stars: 1, horde: 1, time: 0, lastStarTime: 0 });
  });
});

describe("police cars", () => {
  test("none with one star; from the second on, a crew without gangers", () => {
    const d = createDirector(32, mulberry32(7));
    run(d, STAR_TIME - 1);
    expect(d.patrol(0)).toBeNull();
    run(d, 2);
    const crew = d.patrol(0)!;
    expect(crew.length).toBe(PATROL.crew);
    for (const t of crew) expect(t).toBe(1); // the mix of two stars has only officers besides
  });
  test("the next one takes its time, a failed one is tried again soon", () => {
    const d = createDirector(32, mulberry32(8));
    run(d, STAR_TIME + 1);
    d.patrolSent(false);
    expect(d.patrol(0)).toBeNull();
    run(d, PATROL.retry + 0.1);
    expect(d.patrol(0)).not.toBeNull();
    d.patrolSent(true);
    run(d, PATROL.every[0] - 1);
    expect(d.patrol(0)).toBeNull();
    run(d, PATROL.every[1] - PATROL.every[0] + 2);
    expect(d.patrol(0)).not.toBeNull();
  });
  test("they come instead of others, not on top of them", () => {
    const [a, b] = [createDirector(32, mulberry32(9)), createDirector(32, mulberry32(9))];
    run(a, STAR_TIME + 1);
    run(b, STAR_TIME + 1);
    a.patrolSent(true);
    expect(sum(run(b, 20)) - sum(run(a, 20))).toBe(PATROL.crew);
  });
  test("a full street keeps places for a crew that is due", () => {
    const d = createDirector(12, mulberry32(10));
    run(d, STAR_TIME + 1, 12);
    expect(d.patrol(12)).toBeNull();
    expect(d.update(DT, 12 - PATROL.crew).length).toBe(0);
    expect(d.patrol(12 - PATROL.crew)).not.toBeNull();
  });
});

describe("the helicopter", () => {
  const LAST = STAR_TIME * (STARS.length - 1);
  test("comes a while after the last star, one at a time, and again some time after it crashed", () => {
    const d = createDirector(32, mulberry32(11));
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
    const [a, b] = [createDirector(32, mulberry32(12)), createDirector(32, mulberry32(12))];
    run(a, LAST + 30);
    run(b, LAST + 30);
    a.helicopterSent();
    expect(sum(run(b, 20)) - sum(run(a, 20))).toBe(HELICOPTER.instead);
  });
  test("a new run starts without one", () => {
    const d = createDirector(32, mulberry32(13));
    run(d, LAST + HELICOPTER.first + 1);
    d.helicopterSent();
    d.reset();
    run(d, LAST + HELICOPTER.first + 1);
    expect(d.helicopter()).toBe(true);
  });
});
