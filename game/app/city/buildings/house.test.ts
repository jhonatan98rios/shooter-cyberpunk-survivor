import { beforeAll, describe, expect, test } from "bun:test";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { BUILDINGS, DESTRUCTIBLE, HOUSES } from "../config/buildings";
import { EXPLOSIONS } from "../config/explosions";
import { SUBURB } from "../maps/suburb";
import type { House } from "../maps/types";
import { blastDamage, isUnder, reach } from "./building";
import { createFall } from "./fall";
import { prepareFractured } from "./fractured";
import { houseModel } from "./house-model";

const material = new THREE.MeshBasicMaterial();
const pick = (kind: House["kind"], n = 0) => SUBURB.houses.filter((h) => h.kind === kind)[n];
const SAMPLES = [pick("house"), pick("mansion")];

describe("the pieces of a house", () => {
  test("are as big as the whole one, and not too many", () => {
    for (const h of SUBURB.houses) {
      const { blocks, parts, size } = prepareFractured(houseModel(h, material, 7));
      expect(size.x).toBeCloseTo(h.sx, 3);
      expect(size.y).toBeCloseTo(h.h, 3);
      expect(size.z).toBeCloseTo(h.sz, 3);
      expect(parts.length).toBe(1);
      expect(blocks.length).toBeGreaterThan(15);
      expect(blocks.length).toBeLessThan(110);
    }
  });
  test("face outwards on every side", () => {
    const root = houseModel(pick("house"), material, 3);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const m of root.children as THREE.Mesh[]) {
      const p = m.geometry.getAttribute("position");
      for (let i = 0; i < p.count; i += 3) {
        [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, i + k));
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        expect(normal.dot(a.add(b).add(c))).toBeGreaterThan(0); // away from the middle of the piece
      }
    }
  });
});

describe("the fall of a house", () => {
  beforeAll(() => RAPIER.init());
  const play = (h: House) => {
    const { blocks } = prepareFractured(houseModel(h, material, 7));
    const fall = createFall(RAPIER, blocks, { ...BUILDINGS.fall, ...HOUSES[h.kind].fall });
    const local = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const spots = [-0.35, 0, 0.35].flatMap((i) => [-0.35, 0, 0.35].map((k) => ({ x: i * h.sx, z: k * h.sz, hit: false })));
    while (!fall.done()) {
      fall.update(1 / 60);
      const fast = fall.blocks.filter((b) => b.speed > BUILDINGS.crush.minSpeed);
      if (fall.time() > 0.6) for (const s of spots) s.hit ||= fast.some((b) => isUnder(b, s.x, s.z, 0.4, local, turn, BUILDINGS.onRoof.rubble));
    }
    fall.dispose();
    return { fall, hit: spots.filter((s) => s.hit).length / spots.length };
  };
  test.each(SAMPLES.map((h) => [h.kind, h.h, h] as const))("a %s %d m high lies flat and near its lot", (_, __, h) => {
    const { fall, hit } = play(h);
    const size = new THREE.Vector3();
    const tops = fall.blocks.map((b) => b.position.y + reach(b, size).y).sort((a, b) => a - b);
    const far = Math.max(...fall.blocks.map((b) => Math.max(Math.abs(b.position.x) - h.sx / 2, Math.abs(b.position.z) - h.sz / 2)));
    if (process.env.SHOW) console.log(h.kind, h.h, "blocks", tops.length, "median top", tops[tops.length >> 1].toFixed(2), "highest", tops.at(-1)!.toFixed(2), "outside", far.toFixed(1), "time", fall.time().toFixed(1), "hit", hit.toFixed(2));
    expect(tops.at(-1)!).toBeLessThan(Math.max(3.2, h.h * 0.5));
    expect(tops[tops.length >> 1]).toBeLessThan(BUILDINGS.onRoof.rubble + 0.3);
    expect(far).toBeLessThan(h.h + 4);
  });
});

test("a missile brings a house down, a shop takes two and the mansion three", () => {
  const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 5, z: 8 } };
  const one = blastDamage(box, { x: 5, y: 2, z: -0.2 }, EXPLOSIONS.missile);
  expect(Math.ceil(HOUSES.house.health / one)).toBe(1);
  expect(Math.ceil(DESTRUCTIBLE.house_02!.health / one)).toBe(1);
  expect(Math.ceil(DESTRUCTIBLE.market_01!.health / one)).toBe(2);
  expect(Math.ceil(HOUSES.mansion.health / one)).toBe(3);
});
