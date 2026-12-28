import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { PANAMERA } from "../config/cars";
import { TROOPER } from "../config/enemies";
import { mulberry32 } from "../core/math";
import type { Rect } from "../core/collision";
import { createCover, type P3 } from "../cover/probe";
import { NAV } from "../maps/downtown/plan";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { Reposition } from "./reposition";

const DT = 1 / 30;
// His gun is below the roof of the car, whatever the height of the real ones: a tall man shoots over it.
const GUNMAN = { ...TROOPER, radius: 0.4, muzzle: [-0.135, 1.41, 0.36] as const };
const STANDING = 1.35; // m, the player's chest
const CROUCHED = 0.6;

// The car lies along Z with its left side (+X) towards the enemies; the player is at -X.
function setup({ at = [{ x: 2.05, z: 0 }], player = { x: -9, z: 0 }, chestY = STANDING, cars = [new Car(PANAMERA, { x: 0, z: 0, yaw: 0 })], rects = [] as Rect[] } = {}) {
  const cover = createCover({ cars });
  const occupied = (p: { x: number; z: number }, r: number) => cars.some((c) => c.pushOut({ ...p }, r));
  const enemies = at.map((p, i) => {
    const e = new Enemy(GUNMAN, i, mulberry32(i + 1));
    e.place(p, player);
    return e;
  });
  const lines = enemies.map((e) => new Reposition(e, { cover, rects, occupied }));
  const chest: P3 = { ...player, y: chestY };
  const free = enemies.map(() => false);
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += DT) {
      enemies.forEach((e, i) => {
        think(NAV, e, player, true, enemies, rects, DT);
        for (const c of cars) c.pushOut(e, e.type.radius, e.type.walkSpeed * 0.5 * DT);
        free[i] = lines[i].update(player, chest, enemies, DT);
      });
      each?.();
    }
  };
  const [mx, my, mz] = GUNMAN.muzzle;
  // what a real shot from where he stands would hit
  const hits = (e: Enemy) => {
    const yaw = Math.atan2(player.x - e.x, player.z - e.z);
    return cover({ x: e.x + mx * Math.cos(yaw) + mz * Math.sin(yaw), y: my, z: e.z - mx * Math.sin(yaw) + mz * Math.cos(yaw) }, chest);
  };
  return { enemies, free, run, hits, player, cars };
}

describe("Reposition", () => {
  test("behind the cabin he holds his fire, moves, and only then shoots", () => {
    const g = setup();
    const [e] = g.enemies;
    expect(g.hits(e)).not.toBeNull();
    let early = false;
    g.run(4, () => {
      if (g.free[0] && g.hits(e)) early = true;
    });
    expect(early).toBe(false);
    expect(g.free[0]).toBe(true);
    expect(g.hits(e)).toBeNull();
    expect(e.x).toBeGreaterThan(0.98); // still on his side of the car
  });
  test("over the bonnet he may shoot at once and stays", () => {
    const g = setup({ at: [{ x: 2.05, z: 2 }] });
    g.run(DT);
    expect(g.free[0]).toBe(true);
    expect(g.enemies[0].post).toBeNull();
  });
  test("a car next to the target is not his: he shoots at it", () => {
    const g = setup({ at: [{ x: 9, z: 0 }], player: { x: -1.5, z: 0 }, chestY: CROUCHED });
    expect(g.hits(g.enemies[0])).not.toBeNull();
    g.run(1);
    expect(g.free[0]).toBe(true);
    expect(g.enemies[0].post).toBeNull();
  });
  test("two behind the same cabin do not pick the same place", () => {
    const g = setup({ at: [{ x: 2.05, z: -0.6 }, { x: 2.05, z: 0.5 }] });
    g.run(5);
    const [a, b] = g.enemies;
    expect(g.free).toEqual([true, true]);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(GUNMAN.separation * 0.8);
  });
  test("one of a car's crew stays behind it for as long as his post is good, then leaves", () => {
    const g = setup();
    const [e] = g.enemies;
    let good = true;
    e.post = () => (good ? { x: 2.05, z: 0 } : null);
    g.run(12);
    expect(g.free[0]).toBe(true);
    expect(e.post).not.toBeNull();
    good = false;
    g.run(DT);
    expect(e.post).toBeNull();
  });
  test("a car that still rolls to a stop does not make its crew leave", () => {
    const g = setup();
    const [e] = g.enemies;
    e.post = () => ({ x: 2.05, z: 0 });
    g.cars[0].vx = 0.5;
    g.run(1);
    expect(e.post).not.toBeNull();
    expect(e.post?.(g.player)).not.toEqual(g.player);
  });
  test("with no place to shoot from he walks at the target instead of standing there", () => {
    const wall = { x0: -4, x1: -3, z0: -30, z1: 30 }; // hides the target from everywhere around the car
    const g = setup({ rects: [wall], player: { x: -9, z: 0 } });
    const [e] = g.enemies;
    e.post = () => ({ x: 2.05, z: 0 });
    g.run(0.5);
    expect(g.free[0]).toBe(false);
    expect(e.post?.(g.player)).toEqual(g.player);
  });
});
