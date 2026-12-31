import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { BOSS } from "../config/machines";
import { rectFromCentre } from "../core/collision";
import { createHitWorld } from "../core/hits";
import { mulberry32 } from "../core/math";
import { BIG_NAV, FENCES, GROUPS, NAV, WALLS } from "../maps/desert/plan";
import { BossBrain, type BossEvents } from "./boss-brain";

const DT = 1 / 30;
const RECTS = [...WALLS, ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
const PLAIN = { health: 1, damage: 1 };
type P = { x: number; z: number };

function make(at: P, prey: P, seed = 1) {
  const log = { shots: [0, 0, 0], roars: 0, crashes: 0, rages: 0, robots: 0, bursts: 0, over: 0 };
  const on: BossEvents = {
    shoot: (i) => void log.shots[i]++,
    roar: () => void log.roars++,
    crash: () => void log.crashes++,
    rage: () => void log.rages++,
    call: (n) => void (log.robots += n),
    burst: (last) => void (last ? log.over++ : log.bursts++),
  };
  const b = new BossBrain(BIG_NAV, at, prey, PLAIN, mulberry32(seed));
  const play = (s: number, where: P | ((t: number) => P), each: () => void = () => {}, sees = true) => {
    for (let t = 0; t < s; t += DT) {
      b.update(DT, { prey: typeof where === "function" ? where(t) : where, alive: true, sees: [sees, sees, sees], rects: RECTS }, on);
      each();
    }
  };
  return { b, log, play };
}
const OPEN = { x: 0, z: 300 }; // no ruin near

describe("the ways of the boss", () => {
  test("it gets near every group of ruins from everywhere", () => {
    for (const g of GROUPS) expect(BIG_NAV.pathLength({ x: 0, z: 310 }, g)).toBeLessThan(1500);
    expect(BIG_NAV.nodes.length).toBeLessThan(NAV.nodes.length);
  });
});

describe("the boss", () => {
  test("comes from afar, around the ruins, and never through one", () => {
    const prey = { x: 60, z: -5 };
    const { b, play } = make({ x: 20, z: 130 }, prey, 2);
    let near = Infinity;
    play(60, prey, () => {
      near = Math.min(near, Math.hypot(b.x - prey.x, b.z - prey.z));
      expect(WALLS.some((w) => b.x > w.x0 - 7 && b.x < w.x1 + 7 && b.z > w.z0 - 7 && b.z < w.z1 + 7 && b.x > w.x0 && b.x < w.x1)).toBe(false);
    }, false);
    expect(near).toBeLessThan(30);
  });
  test("roars before each charge, and one who steps aside is missed", () => {
    const { b, log, play } = make({ x: 0, z: 240 }, OPEN, 3);
    let struck = 0;
    // he waits, and runs to the side once it comes
    let x = 0;
    for (let i = 0; i < 1200; i++) {
      if (b.phase === "charge" && b.toLocal({ x, z: 300 }).z < 45) x += 7 * DT;
      const before = struck;
      play(DT / 2, { x, z: 300 });
      if (b.phase === "charge" && b.touches({ x, z: 300 }, 0.4)) struck = before + 1;
      if (log.roars > 1) break;
    }
    expect(log.roars).toBeGreaterThan(0);
    expect(struck).toBe(0);
  });
  test("runs over whoever stays where he is", () => {
    const { b, play } = make({ x: 0, z: 240 }, OPEN, 3);
    let struck = false;
    play(25, OPEN, () => (struck ||= b.phase === "charge" && !!b.touches(OPEN, 0.4)));
    expect(struck).toBe(true);
  });
  test("a ruin in its way stuns it", () => {
    const { b, log, play } = make({ x: 60, z: 30 }, { x: 60, z: -30 }, 4);
    b.phase = "charge";
    Object.assign(b, { t: 9, left: 200, speed: 15, yaw: Math.PI });
    play(8, { x: 60, z: -140 });
    expect(log.crashes).toBe(1);
  });
  test("its turrets shoot, and a broken one does not", () => {
    const { b, log, play } = make({ x: 0, z: 250 }, OPEN, 5);
    expect(b.hurtTurret(0, BOSS.turrets.side.health - 1)).toBe(false);
    expect(b.hurtTurret(0, 2)).toBe(true);
    expect(b.hp).toBeCloseTo(BOSS.health * (1 - BOSS.lostTurret));
    play(30, OPEN);
    expect(log.shots[0]).toBe(0);
    expect(log.shots[1]).toBeGreaterThan(20);
    expect(log.shots[2]).toBeGreaterThan(4);
  });
  test("who runs around it gets behind it", () => {
    const { b, play } = make({ x: 0, z: 285 }, OPEN, 6);
    let most = 0; // rad he got off its nose
    play(14, (t) => ({ x: Math.sin(t * 0.52) * 14, z: 285 + Math.cos(t * 0.52) * 14 }), () => {
      const l = b.toLocal({ x: 0, z: 285 });
      expect(Math.hypot(l.x, l.z)).toBeLessThan(14);
    });
    for (let t = 14; t < 30; t += DT) {
      const p = { x: b.x + Math.sin(t * 0.52) * 14, z: b.z + Math.cos(t * 0.52) * 14 };
      play(DT / 2, p);
      const l = b.toLocal(p);
      most = Math.max(most, Math.abs(Math.atan2(l.x, l.z)));
    }
    expect(most).toBeGreaterThan(2);
    expect(BOSS.turnRate * BOSS.near).toBeLessThan(7.5); // slower than he runs
  });
  test("at half its health it rages and calls robots; at none it blows up bit by bit", () => {
    const { b, log, play } = make({ x: 0, z: 250 }, OPEN, 7);
    b.takeDamage(BOSS.health * 0.51);
    play(3, OPEN);
    expect(log.rages).toBe(1);
    expect(log.robots).toBe(BOSS.rage.robots);
    expect(b.takeDamage(BOSS.health)).toBe(true);
    expect(b.takeDamage(1)).toBe(false);
    play(BOSS.end.time + 1, OPEN);
    expect(log.bursts).toBeGreaterThan(5);
    expect(log.over).toBe(1);
    expect(b.phase).toBe("gone");
  });
  test("nobody stands inside it", () => {
    const { b } = make({ x: 10, z: 280 }, { x: 40, z: 300 }, 8);
    for (let i = 0; i < 60; i++) {
      const p = { x: b.x + Math.sin(i) * (i % 11), z: b.z + Math.cos(i) * (i % 11) };
      b.pushOut(p, 0.4);
      const l = b.toLocal(p);
      expect(Math.abs(l.x) > BOSS.half + 0.39 || l.z > BOSS.front + 0.39 || l.z < BOSS.rear - 0.39).toBe(true);
    }
  });
});

describe("a blast against something large", () => {
  const setup = () => {
    const hits = createHitWorld();
    const owner = {};
    const got: string[] = [];
    const box = (name: string, part: "body" | "head", z: number) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 4));
      o.position.z = z;
      o.updateMatrixWorld();
      hits.addHitbox(o, { part, owner, applyDamage: (n) => (got.push(`${name} ${Math.round(n)}`), { head: false, killed: false }) });
      return o;
    };
    return { hits, got, hull: box("hull", "body", 0), back: box("back", "head", -4) };
  };
  const blast = { radius: 4, damage: 100, push: 0 };
  test("what a missile flew into takes all of it, once", () => {
    const { hits, got, back } = setup();
    hits.blast(new THREE.Vector3(4, 0, -6), blast, back);
    expect(got).toEqual(["back 100"]);
  });
  test("one next to it reaches its hull, however far its middle is", () => {
    const { hits, got } = setup();
    hits.blast(new THREE.Vector3(7, 0, 0), blast);
    expect(got.length).toBe(1);
    expect(got[0]).toStartWith("hull");
  });
});
