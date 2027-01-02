import { describe, expect, test } from "bun:test";
import { URUBU } from "../config/machines";
import { rectFromCentre } from "../core/collision";
import { mulberry32 } from "../core/math";
import { hasLineOfSight } from "../enemies/nav";
import { FENCES, NAV, WALLS } from "../maps/desert/plan";
import { RiderBrain } from "./rider-brain";
import { RiderTurns } from "./rider-turns";

const DT = 1 / 30;
const RECTS = [...WALLS, ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
type Prey = { x: number; z: number; vx: number; vz: number };
const stand: Prey = { x: 0, z: 290, vx: 0, vz: 0 };

function pack(n: number, seed: number, at: Prey) {
  const turns = new RiderTurns();
  const all = Array.from({ length: n }, (_, i) => new RiderBrain(NAV, NAV.roadPoint({ x: at.x - 60 + (i % 5) * 12, z: at.z + (i < 5 ? 42 : -50) }), at, { health: 1, damage: 1 }, mulberry32(seed + i)));
  let t = 0;
  const starts: number[] = [];
  const attackers = new Set<RiderBrain>();
  let now: RiderBrain | undefined;
  let hits = 0;
  let most = 0; // charging at the same time
  const run = (s: number, prey: (t: number) => Prey = () => at, { chase = false, each = () => {} }: { chase?: boolean; each?: () => void } = {}) => {
    for (const end = t + s; t < end; t += DT) {
      const p = prey(t);
      const sees = (b: RiderBrain) => hasLineOfSight({ x: b.x, z: b.z }, p, RECTS, URUBU.radius);
      const alive = all.filter((b) => !b.dead);
      turns.update(DT, alive, p, sees, true, chase);
      const one = alive.find((b) => b.order === "attack");
      if (one && one !== now) {
        starts.push(t);
        attackers.add(one);
      }
      now = one;
      for (const b of all) {
        b.update(DT, { prey: p, sees: sees(b), others: alive, rects: RECTS });
        if (b.mode === "charge" && Math.hypot(b.x - p.x, b.z - p.z) < URUBU.hit.reach) {
          hits++;
          b.struck();
        }
      }
      most = Math.max(most, all.filter((b) => b.mode === "charge").length);
      each();
    }
  };
  return { all, run, starts, attackers, hits: () => hits, most: () => most, one: () => all.find((b) => b.order === "attack" && !b.dead) };
}

describe("the Urubus around a player on foot", () => {
  test("come one at a time, each in his turn, without a long break", () => {
    for (const seed of [1, 20, 40]) {
      const p = pack(10, seed, stand);
      p.run(60);
      const gaps = p.starts.slice(1).map((s, i) => s - p.starts[i]);
      if (process.env.SHOW) console.log(seed, p.hits(), gaps.map((g) => g.toFixed(1)).join(" "));
      expect(p.most()).toBe(1);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(URUBU.turns.every - 2 * DT);
      expect(gaps.reduce((a, b) => a + b, 0) / gaps.length).toBeLessThan(URUBU.turns.every + 0.7);
      expect(p.hits()).toBeGreaterThan(8);
      expect(p.attackers.size).toBeGreaterThanOrEqual(8);
    }
  });
  test("circle around him on all sides", () => {
    const p = pack(8, 3, stand);
    p.run(15);
    let [sum, n, widest, samples] = [0, 0, 0, 0];
    p.run(30, undefined, { each: () => {
      const ring = p.all.filter((b) => b.mode === "circle");
      const angles = ring.map((b) => Math.atan2(b.x - stand.x, b.z - stand.z)).sort((a, b) => a - b);
      widest += Math.max(...angles.map((a, i) => (i ? a - angles[i - 1] : a + Math.PI * 2 - angles.at(-1)!)));
      samples++;
      for (const b of ring) {
        sum += Math.hypot(b.x - stand.x, b.z - stand.z);
        n++;
      }
    } });
    if (process.env.SHOW) console.log("radius", sum / n, "widest gap", widest / samples, "on it", n / samples);
    expect(sum / n).toBeWithin(URUBU.circle.radius - 6, URUBU.circle.radius + 6);
    expect(n / samples).toBeGreaterThan(5);
    expect(widest / samples).toBeLessThan(Math.PI); // never all on one side
  });
  test("go with him when he walks", () => {
    const p = pack(6, 5, stand);
    p.run(40, (t) => ({ x: -Math.min(t, 20) * 4.5, z: 290, vx: t < 20 ? -4.5 : 0, vz: 0 }));
    expect(p.most()).toBe(1);
    expect(p.starts.length).toBeGreaterThan(6);
  });
  test("find him behind a ruin", () => {
    const p = pack(6, 6, { x: 60, z: -20, vx: 0, vz: 0 });
    p.run(60);
    if (process.env.SHOW) console.log("ruin", p.hits(), p.starts.length);
    expect(p.hits()).toBeGreaterThan(0);
  });
  test("do not get stuck among the ruins", () => {
    for (const [i, at] of [{ x: -221, z: 52 }, { x: 134, z: -49 }, { x: 118, z: -39 }].entries()) {
      const p = pack(8, 60 + i * 10, { ...at, vx: 0, vz: 0 });
      const was = new Map(p.all.map((b) => [b, { x: b.x, z: b.z, s: 0 }]));
      let longest = 0; // s one did not get 6 m on
      p.run(60, undefined, { each: () => {
        for (const b of p.all) {
          const w = was.get(b)!;
          if (Math.hypot(b.x - w.x, b.z - w.z) > 6) was.set(b, { x: b.x, z: b.z, s: 0 });
          else longest = Math.max(longest, (w.s += DT));
        }
      } });
      expect(longest).toBeLessThan(7);
      expect(p.hits()).toBeGreaterThan(3);
    }
  });
  test("the next one comes when the attacker dies or is knocked over", () => {
    for (const end of [(b: RiderBrain) => void b.takeDamage(1e6), (b: RiderBrain) => b.knockDown({ x: 10, z: 0 })]) {
      const p = pack(5, 7, stand);
      while (!p.one()) p.run(DT);
      const first = p.one()!;
      end(first);
      p.run(6);
      expect(p.starts.length).toBeGreaterThanOrEqual(2);
      expect(p.attackers.size).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("the Urubus around a player who drives", () => {
  test("attack all at once, as free as ever", () => {
    const p = pack(10, 8, stand);
    p.run(30, undefined, { chase: true });
    expect(p.most()).toBeGreaterThan(1);
    expect(p.all.every((b) => b.order === "free")).toBe(true);
    expect(p.hits()).toBeGreaterThan(15);
  });
  test("let go of him but for one when he gets out", () => {
    const p = pack(10, 9, stand);
    const charging = () => p.all.filter((b) => b.mode === "charge").length;
    for (let i = 0; i < 3000 && charging() < 2; i++) p.run(DT, undefined, { chase: true });
    expect(charging()).toBeGreaterThan(1);
    p.run(DT);
    expect(charging()).toBeLessThanOrEqual(1);
  });
});
