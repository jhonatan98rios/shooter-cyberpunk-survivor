import { describe, expect, test } from "bun:test";
import { DRONES as D } from "../config/drones";
import { PISTOL } from "../config/weapons";
import { mulberry32 } from "../core/math";
import { FENCES, footprint, LOTS } from "../plan";
import { rectFromCentre } from "../core/collision";
import type { Point } from "../enemies/nav";
import { DronePilot } from "./drone-pilot";

const DT = 1 / 30;
const city = [...LOTS.map(footprint), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
const inside = (p: Point) => city.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);

function setup(from: Point[], prey: Point, { sees = true, mayShoot = true, rects = city } = {}) {
  const drones = from.map((at, i) => new DronePilot(at, undefined, mulberry32(i + 1)));
  const log = { shots: 0, crashes: 0 };
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += DT) {
      for (const d of drones) d.update(DT, { prey, sees, mayShoot, others: drones, rects }, { shoot: () => log.shots++, crash: () => log.crashes++ });
      each?.();
    }
  };
  return { drones, log, run };
}

describe("drone flight", () => {
  test("reaches the player from another road and stays around him, out of the buildings", () => {
    const from = (prey: Point, other: Point) => ({ prey, other }); // other: on a road that crosses his
    for (const { prey, other } of [from({ x: -100, z: 5 }, { x: -220, z: 80 }), from({ x: 300, z: 160 }, { x: 220, z: 80 }), from({ x: 0, z: 80 }, { x: 60, z: 0 })]) {
      const { drones, run } = setup([{ x: prey.x, z: prey.z }, other], prey);
      run(35, () => drones.forEach((d) => expect(inside(d)).toBe(false)));
      for (const d of drones) {
        expect(Math.hypot(d.x - prey.x, d.z - prey.z)).toBeLessThan(D.around[1] + 5);
        expect(d.y).toBeGreaterThan(D.height[0] - 0.5);
        expect(d.y).toBeLessThan(D.height[1] + 0.5);
      }
    }
  });

  test("they keep apart", () => {
    const { drones, run } = setup([{ x: -90, z: 0 }, { x: -90.2, z: 0 }, { x: -90, z: 0.2 }], { x: -100, z: 5 });
    run(4);
    let close = 0;
    let n = 0;
    run(20, () => {
      n++;
      if (Math.hypot(drones[0].x - drones[1].x, drones[0].z - drones[1].z) < 1) close++;
    });
    expect(close / n).toBeLessThan(0.05);
  });
});

describe("drone attack", () => {
  const prey = { x: -100, z: 5 };
  test("aims first, then a burst, then rests", () => {
    const { drones: [d], log, run } = setup([{ x: -90, z: 5 }], prey);
    let aimed = 0;
    while (log.shots === 0 && aimed < 20) run(DT / 2, () => d.attacking && (aimed += DT));
    expect(aimed).toBeGreaterThan(D.gun.aim * 0.9);
    run(D.gun.interval * D.gun.shots + 0.2);
    expect(log.shots).toBe(D.gun.shots);
    expect(d.attacking).toBe(false);
    run(D.gun.rest[0] - 0.4);
    expect(log.shots).toBe(D.gun.shots);
  });
  test("not without a clear line, nor without a turn", () => {
    for (const no of [{ sees: false }, { mayShoot: false }]) {
      const { log, run } = setup([{ x: -90, z: 5 }], prey, no);
      run(15);
      expect(log.shots).toBe(0);
    }
  });
});

describe("a drone that is shot down", () => {
  test("falls, crashes once, and does not shoot any more", () => {
    const { drones: [d], log, run } = setup([{ x: -90, z: 5 }], { x: -100, z: 5 });
    run(4);
    const shots = log.shots;
    expect(d.takeDamage(D.health - 1)).toBe(false);
    expect(d.takeDamage(5)).toBe(true);
    expect(d.takeDamage(5)).toBe(false);
    expect(d.state).toBe("falling");
    run(6);
    expect([d.state, log.crashes, log.shots]).toEqual(["crashed", 1, shots]);
  });
  test("one that is hacked falls at once, in the middle of its burst, and crashes once", () => {
    const { drones: [d], log, run } = setup([{ x: -90, z: 5 }], { x: -100, z: 5 });
    for (let i = 0; i < 600 && log.shots === 0; i++) run(DT / 2);
    expect(log.shots).toBeGreaterThan(0);
    d.drop();
    d.drop();
    const shots = log.shots;
    expect([d.state, d.attacking, d.takeDamage(1e6)]).toEqual(["falling", false, false]);
    run(6);
    expect([log.shots, log.crashes]).toEqual([shots, 1]);
  });
  test("three bullets of the first pistol are enough", () => {
    expect(D.health).toBeLessThanOrEqual(3 * PISTOL.damage);
  });
});
