import { describe, expect, test } from "bun:test";
import { ROBOT } from "../config/machines";
import { mulberry32 } from "../core/math";
import { hasLineOfSight } from "../enemies/nav";
import { NAV, WALLS } from "../maps/desert/plan";
import { Gun } from "./gun";
import { RobotBrain } from "./robot-brain";
import { Route } from "./way";

const DT = 1 / 30;
const PLAIN = { health: 1, damage: 1 };

describe("a machine's gun", () => {
  const type = { aim: 1, shots: 5, interval: 0.1, rest: [2, 2] as const };
  const play = (g: Gun, s: number, can = true, may = true) => {
    let n = 0;
    for (let t = 0; t < s - 1e-9; t += DT) g.update(DT, can, may, () => n++);
    return n;
  };
  test("it warns before a burst, and rests after it", () => {
    const g = new Gun(type, mulberry32(1));
    expect(play(g, 1.9)).toBe(0);
    expect(g.busy).toBe(true);
    expect(g.warmth).toBeGreaterThan(0.5);
    expect(play(g, 1)).toBe(5);
    expect(g.busy).toBe(false);
    expect(play(g, 1.5)).toBe(0);
  });
  test("it waits for its turn, and stops when he is gone", () => {
    const g = new Gun(type, mulberry32(1));
    expect(play(g, 10, true, false)).toBe(0);
    expect(play(g, 0.5)).toBe(0);
    expect(g.busy).toBe(true);
    play(g, DT, false);
    expect(g.busy).toBe(false);
  });
});

describe("the robot", () => {
  const drive = (r: RobotBrain, prey: { x: number; z: number }, s: number, sees = false, each: () => void = () => {}) => {
    let shots = 0;
    for (let t = 0; t < s; t += DT) {
      r.update(DT, { prey, sees, mayShoot: true, others: [r], rects: WALLS }, () => shots++);
      each();
    }
    return shots;
  };
  const inside = (p: { x: number; z: number }) => WALLS.some((w) => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1);

  test("finds its way around the ruins, never through one", () => {
    // from the other side of the old bank
    const prey = { x: 60, z: -20 };
    const r = new RobotBrain(NAV, { x: 60, z: -110 }, prey, PLAIN, mulberry32(3));
    drive(r, prey, 60, false, () => expect(inside(r)).toBe(false));
    expect(Math.hypot(r.x - prey.x, r.z - prey.z)).toBeLessThan(6);
  });
  test("keeps its distance while it sees him, and shoots", () => {
    const prey = { x: 0, z: 290 };
    const r = new RobotBrain(NAV, { x: 0, z: 335 }, prey, PLAIN, mulberry32(4));
    expect(drive(r, prey, 30, true)).toBeGreaterThan(ROBOT.gun.shots * 2);
    expect(Math.hypot(r.x - prey.x, r.z - prey.z)).toBeWithin(ROBOT.hold - 6, ROBOT.hold + 4);
  });
  test("two do not stand in each other", () => {
    const prey = { x: 0, z: 290 };
    const pair = [0, 0.5].map((x, i) => new RobotBrain(NAV, { x, z: 335 }, prey, PLAIN, mulberry32(5 + i)));
    for (let t = 0; t < 8; t += DT) for (const r of pair) r.update(DT, { prey, sees: false, mayShoot: false, others: pair, rects: WALLS }, () => {});
    expect(Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z)).toBeGreaterThan(1.2);
  });
});

test("a route goes straight where it can, and its first step is always free", () => {
  const route = new Route(NAV, 1.2, 0.5);
  expect(route.next(DT, { x: 0, z: 330 }, { x: 10, z: 290 }, WALLS)).toEqual({ x: 10, z: 290 });
  const me = { x: 60, z: -110 };
  route.forget();
  expect(hasLineOfSight(me, route.next(DT, me, { x: 60, z: -20 }, WALLS), WALLS, 1.1)).toBe(true);
});

test("the models carry their paint in the one colour layer the game shows", async () => {
  for (const name of ["robot", "boss"]) {
    const file = await Bun.file(`public/3D/desert/${name}.glb`).arrayBuffer();
    const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, new DataView(file).getUint32(12, true))));
    const layers = gltf.meshes.flatMap((m: { primitives: { material: number; attributes: object }[] }) => m.primitives)
      .filter((p: { material: number }) => gltf.materials[p.material].name === "R_body")
      .map((p: { attributes: object }) => Object.keys(p.attributes).filter((k) => k.startsWith("COLOR")).join());
    expect(new Set(layers)).toEqual(new Set(["COLOR_0"]));
  }
});
