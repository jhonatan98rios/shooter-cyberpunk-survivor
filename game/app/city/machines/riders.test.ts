import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { OLD_CAR, OLD_TRUCK, PANAMERA, POLICE_CAR, POLICE_RANGER } from "../config/cars";
import { URUBU } from "../config/machines";
import { groundAt } from "../core/ground";
import { mulberry32 } from "../core/math";
import { hasLineOfSight } from "../enemies/nav";
import { FENCES, NAV, WALLS } from "../maps/desert/plan";
import { rectFromCentre } from "../core/collision";
import * as THREE from "three";
import { RiderBrain } from "./rider-brain";
import { Thrown } from "./thrown";

const DT = 1 / 30;
const RECTS = [...WALLS, ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];

// How often it gets to him in this time, and how near, while he moves as `prey` says.
function ride(seed: number, from: { x: number; z: number }, s: number, prey: (t: number) => { x: number; z: number; vx: number; vz: number }) {
  const b = new RiderBrain(NAV, from, prey(0), { health: 1, damage: 1 }, mulberry32(seed));
  let hits = 0;
  let still = 0; // s it hardly moved
  let away = 0;
  for (let t = 0, wait = 0; t < s; t += DT) {
    const p = prey(t);
    b.update(DT, { prey: p, sees: hasLineOfSight({ x: b.x, z: b.z }, p, RECTS, URUBU.radius), others: [b], rects: RECTS });
    wait -= DT;
    const far = Math.hypot(b.x - p.x, b.z - p.z);
    away = Math.max(away, t > 10 ? far : 0);
    if (far < URUBU.hit.reach && wait <= 0) {
      hits++;
      wait = 1;
      b.struck();
    }
    if (b.speed < 3) still += DT;
    expect(WALLS.some((w) => b.x > w.x0 && b.x < w.x1 && b.z > w.z0 && b.z < w.z1)).toBe(false);
  }
  return { hits, still, away };
}

describe("an Urubu", () => {
  const stand = { x: 0, z: 290, vx: 0, vz: 0 };
  test("runs over whoever stands still, again and again, and never stops", () => {
    for (const seed of [1, 2, 3]) {
      const r = ride(seed, { x: 60, z: 335 }, 60, () => stand);
      expect(r.hits).toBeGreaterThanOrEqual(5);
      expect(r.hits).toBeLessThan(16); // he has time to shoot between two
      expect(r.still).toBe(0);
      expect(r.away).toBeWithin(20, 120);
    }
  });
  test("misses who steps aside at the last moment", () => {
    // he runs to and fro across its way
    const speed = 7;
    const dodge = (t: number) => {
      const k = Math.floor(t / 0.9) % 2 ? -1 : 1;
      const into = t % 0.9;
      return { x: k > 0 ? into * speed : (0.9 - into) * speed, z: 290, vx: k * speed, vz: 0 };
    };
    const hits = [4, 5, 6, 7].reduce((n, seed) => n + ride(seed, { x: 0, z: 340 }, 60, dodge).hits, 0) / 4;
    expect(hits).toBeLessThan(ride(4, { x: 0, z: 340 }, 60, () => stand).hits);
  });
  test("gets around the ruins to somebody behind one", () => {
    const behind = { x: 60, z: -20, vx: 0, vz: 0 };
    expect(ride(8, { x: 60, z: -130 }, 60, () => behind).hits).toBeGreaterThan(0);
  });
  test("falls and is gone a moment later", () => {
    const b = new RiderBrain(NAV, { x: 0, z: 330 }, stand, { health: 1, damage: 1 });
    expect(b.takeDamage(URUBU.health - 1)).toBe(false);
    expect(b.takeDamage(2)).toBe(true);
    for (let t = 0; t < URUBU.fall.time + 0.1; t += DT) b.update(DT, { prey: stand, sees: true, others: [], rects: RECTS });
    expect(b.gone).toBe(true);
    expect(Math.abs(b.lean)).toBeGreaterThan(1.2);
  });
  test("gets up again after a hit he survives, and comes back", () => {
    const b = new RiderBrain(NAV, { x: 0, z: 330 }, stand, { health: 1, damage: 1 }, mulberry32(2));
    const senses = { prey: stand, sees: true, others: [], rects: RECTS };
    b.takeDamage(50);
    b.knockDown({ x: 12, z: 0 });
    const at = (s: number) => {
      for (let t = 0; t < s; t += DT) b.update(DT, senses);
    };
    at(1.5);
    expect([b.down, b.dead, b.lying > 0.9]).toEqual([true, false, true]);
    b.bump(); // a car pushes it along
    expect(b.down).toBe(true);
    at(URUBU.knock.time + URUBU.knock.rise - 1.4);
    expect([b.down, b.lying]).toEqual([false, 0]);
    at(2);
    expect(b.speed).toBeGreaterThan(10);
    expect(b.hp).toBe(URUBU.health - 50);
  });
  test("does not ride into the same parked car again once he is up", () => {
    const b = new RiderBrain(NAV, { x: 0, z: 330 }, stand, { health: 9, damage: 1 }, mulberry32(2));
    const car = new Car(OLD_CAR, { x: 0, z: 322, yaw: Math.PI / 2 }); // across his way
    let crashes = 0;
    for (let t = 0; t < 9; t += DT) {
      b.update(DT, { prey: stand, sees: true, others: [], rects: RECTS });
      if (!b.down && car.impact(b, URUBU.radius, DT, b.velocity) >= 5) {
        crashes++;
        b.knockDown(car.shove(b));
      }
      car.pushOut(b, URUBU.radius);
    }
    expect(crashes).toBe(1);
    expect(b.down).toBe(false);
  });
  test("shot while he lies there, he does not get up", () => {
    const b = new RiderBrain(NAV, { x: 0, z: 330 }, stand, { health: 1, damage: 1 });
    b.knockDown({ x: 12, z: 0 });
    expect(b.takeDamage(1e6)).toBe(true);
    for (let t = 0; t < 1.2; t += DT) b.update(DT, { prey: stand, sees: true, others: [], rects: RECTS });
    expect([b.down, b.gone]).toEqual([false, true]);
  });
  test("is thrown ahead of the car that kills it, skids round and lies", () => {
    const b = new RiderBrain(NAV, { x: 0, z: 330 }, stand, { health: 1, damage: 1 });
    const yaw = b.yaw;
    b.takeDamage(1e6);
    b.knockDown({ x: 20, z: 0 }); // from its side
    let top = 0;
    for (let t = 0; t < URUBU.fall.time; t += DT) {
      b.update(DT, { prey: stand, sees: true, others: [], rects: RECTS });
      top = Math.max(top, b.y - groundAt(b.x, b.z));
    }
    expect(b.x).toBeWithin(4, 9);
    expect(top).toBeGreaterThan(0.15);
    expect(b.airborne).toBe(false);
    expect(Math.abs(b.yaw - yaw)).toBeGreaterThan(0.8);
    expect(b.lying).toBeGreaterThan(0.9);
  });
});

describe("a rider thrown off", () => {
  const fly = (own: { x: number; z: number }, shove: { x: number; z: number }, dt = DT, rects = RECTS) => {
    const f = new Thrown({ x: 0, y: 0.97, z: 330 }, new THREE.Quaternion(), own, shove, undefined, mulberry32(3));
    let top = 0;
    for (let t = 0; t < 3; t += dt) {
      f.update(dt, rects);
      top = Math.max(top, f.y);
    }
    return { f, top };
  };
  test("flies over the bonnet of a parked car, lands and lies on his side", () => {
    for (const dt of [1 / 20, 1 / 30, 1 / 60]) {
      const { f, top } = fly({ x: 0, z: -15 }, { x: 0, z: 0 }, dt);
      expect(top).toBeGreaterThan(1.7);
      expect(330 - f.z).toBeWithin(5, 12);
      expect(f.rests).toBe(true);
      expect(f.y).toBeCloseTo(URUBU.thrown.lying);
      expect(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(f.rotation).y)).toBeGreaterThan(0.95);
      expect(f.gone).toBe(false);
    }
  });
  test("gets over every parked car he rides into the side of", () => {
    for (const type of [OLD_CAR, OLD_TRUCK, PANAMERA, POLICE_CAR, POLICE_RANGER]) {
      const car = new Car(type, { x: 0, z: 0, yaw: 0 });
      const f = new Thrown({ x: type.half.x + URUBU.radius, y: 0.97, z: 0 }, new THREE.Quaternion(), { x: -URUBU.cruise, z: 0 }, { x: 0, z: 0 }, undefined, mulberry32(3));
      for (let t = 0; t < 3; t += DT) {
        f.update(DT, []);
        if (!f.rests && car.hullTop > f.y) car.pushOut(f, URUBU.thrown.radius);
      }
      expect(f.x).toBeLessThan(-type.half.x);
    }
  });
  test("goes the way of the car that hits him", () => {
    expect(fly({ x: 0, z: 0 }, { x: 22, z: 0 }).f.x).toBeWithin(7, 16);
  });
  test("is stopped by a wall", () => {
    const wall = { x0: 4, x1: 4.3, z0: 320, z1: 340 };
    expect(fly({ x: 0, z: 0 }, { x: 40, z: 0 }, 1 / 20, [wall]).f.x).toBeLessThan(4);
  });
});
