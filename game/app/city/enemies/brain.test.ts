import { describe, expect, test } from "bun:test";
import { POLICE } from "../config/enemies";
import { mulberry32 } from "../core/math";
import { rectFromCentre } from "../core/collision";
import { think } from "./brain";
import { Enemy } from "./enemy";

const enemyAt = (x: number, z: number) => {
  const e = new Enemy(POLICE, 0, mulberry32(3));
  e.x = x;
  e.z = z;
  return e;
};

describe("think", () => {
  test("walks toward a far target at walkSpeed", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0; // already facing +Z
    const r = think(e, { x: 0, z: 50 }, true, [], [], 1);
    expect(r.dist).toBeCloseTo(50);
    expect(e.moving).toBe(true);
    expect(e.z).toBeCloseTo(POLICE.walkSpeed);
    expect(e.x).toBeCloseTo(0);
  });
  test("stops inside stopDist", () => {
    const e = enemyAt(0, 0);
    think(e, { x: 0, z: POLICE.stopDist - 1 }, true, [], [], 1);
    expect(e.moving).toBe(false);
    expect(e.z).toBe(0);
  });
  test("does not walk when the target is dead", () => {
    const e = enemyAt(0, 0);
    think(e, { x: 0, z: 50 }, false, [], [], 1);
    expect(e.moving).toBe(false);
    expect(e.z).toBe(0);
  });
  test("turns toward the target no faster than turnRate", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0;
    think(e, { x: 50, z: 0 }, true, [], [], 0.05); // target is at yaw PI/2
    expect(e.yaw).toBeCloseTo(POLICE.turnRate * 0.05);
  });
  test("wants a shot only in range and when the timer is up", () => {
    const e = enemyAt(0, 0);
    e.shootT = 0;
    expect(think(e, { x: 0, z: POLICE.fireRange - 1 }, true, [], [], 0.01).wantsShot).toBe(true);
    e.shootT = 0;
    expect(think(e, { x: 0, z: POLICE.fireRange + 5 }, true, [], [], 0.01).wantsShot).toBe(false);
    e.shootT = 5;
    expect(think(e, { x: 0, z: 5 }, true, [], [], 0.01).wantsShot).toBe(false);
    e.shootT = 0;
    expect(think(e, { x: 0, z: 5 }, false, [], [], 0.01).wantsShot).toBe(false);
  });
  test("timers count down", () => {
    const e = enemyAt(0, 0);
    e.shootT = 1;
    e.aimT = 1;
    think(e, { x: 0, z: 5 }, true, [], [], 0.25);
    expect(e.shootT).toBeCloseTo(0.75);
    expect(e.aimT).toBeCloseTo(0.75);
  });
  test("a building in the way keeps him outside it", () => {
    const e = enemyAt(0, 0);
    e.yaw = 0;
    const wall = rectFromCentre(0, 1.5, 10, 2); // z 0.5..2.5 right in front
    for (let i = 0; i < 100; i++) think(e, { x: 0, z: 50 }, true, [], [wall], 0.05);
    expect(e.z).toBeLessThanOrEqual(0.5 - POLICE.radius + 1e-6);
  });
  test("pushes away from a living neighbour, ignores a dead one", () => {
    const a = enemyAt(0, 0);
    a.yaw = 0;
    const b = enemyAt(0.1, 0.5);
    think(a, { x: 0, z: 50 }, true, [a, b], [], 0.1);
    const moved = { x: a.x, z: a.z };
    const a2 = enemyAt(0, 0);
    a2.yaw = 0;
    const dead = enemyAt(0.1, 0.5);
    dead.dead = true;
    think(a2, { x: 0, z: 50 }, true, [a2, dead], [], 0.1);
    expect(a2.x).toBeCloseTo(0); // untouched by the corpse
    expect(moved.x).toBeLessThan(0); // pushed to the other side of b (b is at +x)
  });
});
