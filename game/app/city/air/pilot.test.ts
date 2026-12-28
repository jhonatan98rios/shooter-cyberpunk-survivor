import { describe, expect, test } from "bun:test";
import { HELICOPTER as H } from "../config/helicopter";
import { mulberry32 } from "../core/math";
import type { Point } from "../enemies/nav";
import { ASSETS } from "../config/assets";
import { LOTS, NAV } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { arrivalPoint, Pilot, type Prey } from "./pilot";

const ONE = { health: 1, damage: 1 };
const DT = 1 / 30;
const high = LOTS.filter((l) => ASSETS[l.asset].h > H.altitude).map(footprint); // the ones it could fly into
const still = (p: Point): Prey => ({ ...p, vx: 0, vz: 0, alive: true });

function setup(at: Point, seed = 1) {
  const pilot = new Pilot(NAV, at, ONE, mulberry32(seed));
  const log = { shots: 0, rockets: [] as { t: number; pod: number; at: Point }[], crashes: 0 };
  let t = 0;
  const run = (s: number, prey: Prey | (() => Prey), sees = true, each?: () => void) => {
    for (let i = 0; i < Math.round(s / DT); i++) {
      t += DT;
      pilot.update(DT, typeof prey === "function" ? prey() : prey, sees, {
        shoot: () => log.shots++,
        rocket: (pod, p) => log.rockets.push({ t, pod, at: p }),
        crash: () => log.crashes++,
      });
      each?.();
    }
  };
  return { pilot, log, run };
}
const inBuilding = (p: Point) => high.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);

const PLACES: Point[] = [{ x: -100, z: 5 }, { x: 300, z: 160 }, { x: 0, z: 80 }, { x: 220, z: 60 }, { x: -440, z: 80 }, { x: 0, z: -100 }, { x: 430, z: 5 }, { x: -430, z: 155 }];

describe("helicopter flight", () => {
  test("comes from far away and reaches the player from everywhere on the map", () => {
    for (const at of PLACES) {
      expect(NAV.pathLength(at, arrivalPoint(NAV, at))).toBeGreaterThanOrEqual(80);
      const { pilot, run } = setup(at);
      run(40, still(at));
      expect(pilot.arriving).toBe(false);
      expect(Math.hypot(pilot.x - at.x, pilot.z - at.z)).toBeLessThan(H.reach);
      expect(pilot.y).toBeCloseTo(H.altitude);
    }
  });
  test("never flies into a building, standing player or not", () => {
    for (const at of PLACES) {
      const { pilot, run } = setup(at, 3);
      run(90, still(at), true, () => expect(inBuilding(pilot)).toBe(false));
    }
  });
  test("follows him around corners", () => {
    // along A1, down the middle connector, along A2
    const legs: Point[] = [{ x: -100, z: 5 }, { x: 0, z: 5 }, { x: 0, z: 155 }, { x: 120, z: 155 }];
    const p = { ...legs[0] };
    let leg = 1;
    const { pilot, run } = setup(p);
    run(75, () => {
      const g = legs[leg];
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      const v = { x: 0, z: 0 };
      if (d < 0.5) leg = Math.min(legs.length - 1, leg + 1);
      else Object.assign(v, { x: ((g.x - p.x) / d) * 8, z: ((g.z - p.z) / d) * 8 });
      p.x += v.x * DT;
      p.z += v.z * DT;
      return { ...p, vx: v.x, vz: v.z, alive: true };
    }, true, () => expect(inBuilding(pilot)).toBe(false));
    expect(Math.hypot(pilot.x - p.x, pilot.z - p.z)).toBeLessThan(H.reach);
  });
  test("passes over him to his other side now and then", () => {
    const { pilot, run } = setup(PLACES[0]);
    const sides = new Set<number>();
    run(20, still(PLACES[0]));
    run(60, still(PLACES[0]), true, () => sides.add(Math.sign(pilot.x - PLACES[0].x)));
    expect(sides.has(1) && sides.has(-1)).toBe(true);
  });
});

describe("helicopter attacks", () => {
  test("aims before it shoots, and shoots a whole burst", () => {
    const { pilot, log, run } = setup(PLACES[0]);
    let aimed = 0;
    while (log.shots === 0) run(DT, still(PLACES[0]), true, () => (aimed += pilot.aiming ? DT : 0));
    expect(aimed).toBeGreaterThanOrEqual(H.gun.aim);
    run(H.gun.shots * H.gun.interval + 0.1, still(PLACES[0]));
    expect(log.shots).toBe(H.gun.shots);
  });
  test("does nothing to a player it cannot see, or a dead one", () => {
    const a = setup(PLACES[0]);
    a.run(60, still(PLACES[0]), false);
    const b = setup(PLACES[0]);
    b.run(60, { ...still(PLACES[0]), alive: false });
    for (const { log } of [a, b]) expect([log.shots, log.rockets.length]).toEqual([0, 0]);
  });
  test("rockets come in pairs, the second one ahead of him; a runner gets away from both", () => {
    const { log, run } = setup(PLACES[0]);
    run(60, still(PLACES[0]));
    expect(log.rockets.length).toBeGreaterThanOrEqual(6);
    expect(log.rockets.slice(0, 2).map((r) => r.pod)).toEqual([0, 1]);
    expect(log.rockets[2].t - log.rockets[0].t).toBeGreaterThanOrEqual(H.rockets.every - DT);
    const R = H.rockets;
    const run8 = (t: number) => 8 * t; // m he has covered since the first mark
    expect(run8(R.flight)).toBeGreaterThan(R.explosion.radius);
    expect(run8(R.gap + R.flight) - run8(R.lead)).toBeGreaterThan(R.explosion.radius);
  });
});

describe("helicopter health", () => {
  test("the five-star bonus counts, and it falls to the ground and crashes once", () => {
    const pilot = new Pilot(NAV, PLACES[0], { health: 2, damage: 1.5 });
    expect([pilot.hp, pilot.damage]).toEqual([H.health * 2, 1.5]);
    const g = setup(PLACES[0]);
    g.run(20, still(PLACES[0]));
    expect(g.pilot.takeDamage(H.health - 1)).toBe(false);
    expect(g.pilot.takeDamage(1)).toBe(true);
    expect(g.pilot.takeDamage(1)).toBe(false);
    const { shots } = g.log;
    g.run(6, still(PLACES[0]));
    expect(g.log).toMatchObject({ shots, crashes: 1 });
    expect(g.pilot.state).toBe("crashed");
    expect(inBuilding(g.pilot)).toBe(false);
  });
});
