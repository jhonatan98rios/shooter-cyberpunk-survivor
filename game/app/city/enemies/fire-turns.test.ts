import { describe, expect, test } from "bun:test";
import { FIRE_TURNS, OFFICER } from "../config/enemies";
import { mulberry32 } from "../core/math";
import { Enemy } from "./enemy";
import { giveTurns, type Shooter } from "./fire-turns";

const group = (n: number): Shooter[] => Array.from({ length: n }, (_, i) => ({ enemy: new Enemy(OFFICER, i, mulberry32(i + 1)), dist: 10 + i, ready: true }));
const holding = (g: Shooter[]) => g.filter((s) => s.enemy.turnT > 0).map((s) => s.enemy.slot);

describe("giveTurns", () => {
  test("only `max` hold a turn, the nearest first", () => {
    const g = group(10);
    giveTurns(g, 3, 0.016);
    expect(holding(g)).toEqual([0, 1, 2]);
  });
  test("never more than max, and everybody gets a turn in time", () => {
    const g = group(8);
    const had = new Set<number>();
    for (let t = 0; t < 40; t += 0.05) {
      giveTurns(g, 3, 0.05);
      expect(holding(g).length).toBeLessThanOrEqual(3);
      holding(g).forEach((s) => had.add(s));
    }
    expect(had.size).toBe(8);
  });
  test("losing sight of the target or dying passes the turn on", () => {
    const g = group(3);
    giveTurns(g, 1, 0.016);
    g[0].ready = false;
    giveTurns(g, 1, 0.016);
    expect(holding(g)).toEqual([1]);
    g[1].enemy.dead = true;
    giveTurns(g, 1, 0.016);
    expect(holding(g)).toEqual([2]);
  });
  test("a lone enemy goes again right away: there is nobody else to wait for", () => {
    const g = group(1);
    for (let t = 0; t < 20; t += 0.05) {
      giveTurns(g, 3, 0.05);
      expect(holding(g)).toEqual([0]);
    }
  });
  test("a new turn starts with a moment of aiming", () => {
    const g = group(1);
    g[0].enemy.shootT = -5;
    giveTurns(g, 1, 0.016);
    expect(g[0].enemy.shootT).toBeGreaterThanOrEqual(FIRE_TURNS.windup[0]);
  });
});
