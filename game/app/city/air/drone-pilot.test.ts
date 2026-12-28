import { describe, expect, test } from "bun:test";
import { DRONES as D } from "../config/drones";
import { PISTOL } from "../config/weapons";
import { DRONE_HACKS } from "../config/hacks";
import { mulberry32 } from "../core/math";
import { FENCES, LOTS, NAV } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { rectFromCentre } from "../core/collision";
import type { Point } from "../enemies/nav";
import { DronePilot, nearestFoe } from "./drone-pilot";
import { hasLineOfSight } from "../enemies/nav";

const DT = 1 / 30;
const city = [...LOTS.map(footprint), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
const inside = (p: Point) => city.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);

function setup(from: Point[], prey: Point, { sees = true, mayShoot = true, rects = city } = {}) {
  const drones = from.map((at, i) => new DronePilot(NAV, at, undefined, mulberry32(i + 1)));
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

describe("a hacked drone", () => {
  const prey = { x: -100, z: 5 };
  const foe = { x: -108, y: 1.2, z: 3 };
  function hacked(id: keyof typeof DRONE_HACKS, target: typeof foe | null) {
    const d = new DronePilot(NAV, { x: -92, z: 5 }, undefined, mulberry32(3));
    const log = { shots: 0, crashes: 0, at: [0, 0, 0], ally: 0 };
    const senses = { prey, sees: true, mayShoot: true, others: [d], rects: city };
    for (let t = 0; t < 1.5; t += DT) d.update(DT, senses, { shoot() {}, crash() {} });
    d.hijack(DRONE_HACKS[id], target);
    for (let t = 0; t < 12; t += DT) {
      if (d.state === "ally") log.ally += DT;
      d.update(DT, { ...senses, foe: target, foeSeen: !!target }, { shoot: () => log.shots++, crash: () => (log.crashes++, (log.at = [d.x, d.y, d.z])) });
    }
    return { d, ...log };
  }
  const off = (at: number[]) => Math.hypot(at[0] - foe.x, at[1] - foe.y, at[2] - foe.z);

  test("Crash falls, Kamikaze hits the enemy, both explode once", () => {
    const [a, b] = [hacked("droneHack", foe), hacked("droneKamikaze", foe)];
    expect([a.crashes, a.shots, b.crashes, b.shots]).toEqual([1, 0, 1, 0]);
    expect(off(a.at)).toBeGreaterThan(4);
    expect(off(b.at)).toBeLessThan(1.7);
  });
  test("Ally fights for 3 s and then throws itself at him, once", () => {
    const { crashes, shots, ally, at } = hacked("droneAlly", foe);
    expect(ally).toBeCloseTo(DRONE_HACKS.droneAlly.ally, 1);
    expect(shots).toBeGreaterThanOrEqual(D.gun.shots);
    expect(crashes).toBe(1);
    expect(off(at)).toBeLessThan(1.7);
  });
  test("with no enemy it falls, and an ally does not shoot", () => {
    for (const id of ["droneKamikaze", "droneAlly"] as const) {
      const { crashes, shots, at } = hacked(id, null);
      expect([crashes, shots]).toEqual([1, 0]);
      expect(at[1]).toBeCloseTo(D.fall.ground);
    }
  });
  test("an ally can still be shot down", () => {
    const d = new DronePilot(NAV, { x: -92, z: 5 });
    d.hijack(DRONE_HACKS.droneAlly, foe);
    expect([d.takeDamage(1e3), d.state, d.takeDamage(1)]).toEqual([true, "falling", false]);
  });
  test("goes for the nearest enemy that no building hides", () => {
    const at = (x: number) => ({ x, y: 1, z: 0 });
    const wall = [{ x0: 4, x1: 5, z0: -3, z1: 3 }];
    const pick = (xs: number[]) => nearestFoe(at(0), xs.map(at), (p) => p, wall)?.x ?? null;
    expect(pick([-12, -9, 7])).toBe(-9);
    expect(pick([7, -D.foes - 1])).toBeNull();
  });
});

describe("over the houses of the suburb", () => {
  const house = { x0: 10, x1: 22, z0: -6, z1: 6, top: 6 };
  const senses = (prey: { x: number; y: number; z: number }) => ({ prey, sees: false, mayShoot: false, others: [], rects: [house] });
  const none = { shoot: () => {}, crash: () => {} };
  test("it flies over a roof and comes to see a player behind the house", () => {
    const d = new DronePilot(NAV, { x: 0, z: 0 }, undefined, mulberry32(4));
    const prey = { x: 27, y: 1.7, z: 0 };
    let seen = 0;
    for (let i = 0; i < 900; i++) {
      d.update(1 / 30, senses(prey), none);
      if (d.x > house.x0 && d.x < house.x1 && Math.abs(d.z) < house.z1) expect(d.y).toBeGreaterThan(house.top);
      if (hasLineOfSight(d, prey, [house])) seen++;
    }
    expect(seen).toBeGreaterThan(450);
  });
  test("it stays above a player on a roof, and falls onto the roof", () => {
    const d = new DronePilot(NAV, { x: 0, z: 0 }, undefined, mulberry32(9));
    for (let i = 0; i < 600; i++) d.update(1 / 30, senses({ x: 16, y: 7.7, z: 0 }), none);
    expect(d.y).toBeGreaterThan(house.top + 3);
    Object.assign(d, { x: 16, z: 0, vx: 0, vz: 0 });
    d.drop();
    for (let i = 0; i < 120; i++) d.update(1 / 30, senses({ x: 16, y: 7.7, z: 0 }), none);
    expect(d.state).toBe("crashed");
    expect(d.y).toBeGreaterThan(house.top);
  });
});
