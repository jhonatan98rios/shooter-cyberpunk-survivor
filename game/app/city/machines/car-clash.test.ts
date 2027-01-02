import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { BIKE } from "../config/bikes";
import { OLD_CAR, OLD_TRUCK } from "../config/cars";
import { URUBU } from "../config/machines";
import { mulberry32 } from "../core/math";
import { NAV } from "../maps/desert/plan";
import { clash } from "./car-clash";
import { RiderBrain } from "./rider-brain";

const DT = 1 / 60;
const KMH = 1 / 3.6;
const TYPES = [["old car", OLD_CAR], ["truck", OLD_TRUCK], ["motorcycle", BIKE]] as const;

const driving = (type: (typeof TYPES)[number][1], speed: number) => Object.assign(new Car(type, { x: 0, z: 300, yaw: 0 }), { vz: speed });
// side: where he touches it. v: his speed
const touching = (car: Car, side: "front" | "rear" | "left" | "right", v: { x: number; z: number }) => {
  const { x: hx, z: hz } = car.type.half;
  const r = URUBU.radius + 0.1;
  const at = { front: { x: 0, z: hz + r }, rear: { x: 0, z: -hz - r }, left: { x: hx + r, z: 0 }, right: { x: -hx - r, z: 0 } }[side];
  return { ...car.toWorld(at), velocity: v };
};

for (const [name, type] of TYPES)
  describe(`an Urubu and the ${name} of the player`, () => {
    test("he attacks it from every side while it stands", () => {
      const car = driving(type, 0);
      const ways = { front: { x: 0, z: -21 }, rear: { x: 0, z: 21 }, left: { x: -21, z: 0 }, right: { x: 21, z: 0 } } as const;
      for (const side of ["front", "rear", "left", "right"] as const) {
        const c = clash(car, touching(car, side, ways[side]), DT)!;
        expect([c.kind, Math.round(c.speed)]).toEqual(["attack", 21]);
      }
    });
    test("he attacks the side and the rear of it while it drives fast", () => {
      const car = driving(type, 60 * KMH);
      expect(clash(car, touching(car, "left", { x: -20, z: 5 }), DT)?.kind).toBe("attack");
      expect(clash(car, touching(car, "rear", { x: 0, z: 21 }), DT)?.kind).toBe("attack");
    });
    test("run over, it is the speed of the player that counts", () => {
      const head = (kmh: number, v = -21) => {
        const car = driving(type, kmh * KMH);
        return clash(car, touching(car, "front", { x: 0, z: v }), DT)?.kind;
      };
      expect([head(10), head(30), head(55), head(55, 0)]).toEqual(["attack", "knock", "kill", "kill"]);
    });
    test("nothing happens side by side, or on the way off", () => {
      const car = driving(type, 15);
      expect(clash(car, touching(car, "left", { x: 0, z: 15 }), DT)).toBeNull();
      expect(clash(car, touching(car, "left", { x: 10, z: 15 }), DT)).toBeNull();
      expect(clash(car, { x: 9, z: 300, velocity: { x: -20, z: 0 } }, DT)).toBeNull();
    });
  });

test("he bounces off every side, stays on his wheels and rides away", () => {
  for (const type of [OLD_CAR, OLD_TRUCK])
    for (const dt of [1 / 60, 1 / 20])
      for (let a = 0; a < 16; a++) {
        const car = new Car(type, { x: 0, z: 300, yaw: 0 });
        const from = { x: Math.sin((a / 16) * Math.PI * 2) * 12, z: 300 + Math.cos((a / 16) * Math.PI * 2) * 12 };
        const b = new RiderBrain(NAV, from, car, { health: 1, damage: 1 }, mulberry32(a + 1));
        b.speed = URUBU.charge.speed;
        let [hits, since, inside] = [0, 0, 0];
        for (let t = 0; t < 3 && since < 1.2; t += dt) {
          b.update(dt, { prey: { x: 0, z: 300, vx: 0, vz: 0 }, sees: true, others: [], rects: [] });
          const c = hits ? null : clash(car, b, dt);
          if (c) {
            hits++;
            b.glance(c.out);
          }
          if (car.pushOut(b, URUBU.radius) && !b.glancing) b.bump();
          if (hits) since += dt;
          if (car.distanceTo(b) === 0) inside++;
          expect(b.down).toBe(false);
          expect(b.lying).toBeLessThan(0.1);
        }
        expect([hits, inside]).toEqual([1, 0]);
        expect(car.distanceTo(b)).toBeGreaterThan(5);
      }
});

test("the player who steers into one who only rides next to him hits him, and not the other way round", () => {
  const kind = (kmh: number, v: number, steady: boolean) => {
    const car = driving(OLD_CAR, kmh * KMH);
    return clash(car, touching(car, "left", { x: -v, z: kmh * KMH }), DT, steady)?.kind;
  };
  expect([kind(60, 4, true), kind(35, 4, true), kind(60, 4, false), kind(60, 2.5, true)]).toEqual(["kill", "knock", "attack", "attack"]);
});
