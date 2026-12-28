import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { moveCars } from "../cars/motion";
import { POLICE_CAR, POLICE_RANGER, type CarType } from "../config/cars";
import { ENEMIES } from "../config/enemies";
import { PATROL } from "../config/patrols";
import type { Exit } from "../enemies/squad";
import { NAV } from "../maps/downtown/plan";
import { createPatrols, postBehind } from "./patrols";

const ONE = { health: 1, damage: 1 };

function setup() {
  const cars: Car[] = [];
  const target = { x: -100, z: 5 };
  const facing = { x: 1, z: 0 };
  const out: { tier: number; from: Exit }[] = [];
  const lost: number[] = [];
  const patrols = createPatrols({
    fleet: {
      cars,
      spawn: (type: CarType, pose) => {
        const car = new Car(type, pose);
        cars.push(car);
        return car;
      },
      remove: (car) => cars.splice(cars.indexOf(car), 1),
    },
    rects: [], nav: NAV, target: () => target, facing: () => facing,
    getOut: (tier, _, from) => out.push({ tier, from }),
    onLost: (tier) => lost.push(tier),
  });
  const run = (s: number, driven: Car | null = null) => {
    for (let t = 0; t < s; t += 1 / 60) moveCars(1 / 60, cars, [], patrols.update(1 / 60, driven));
  };
  return { cars, target, facing, out, lost, patrols, run };
}

describe("patrols", () => {
  test("the crew gets out on the left, hidden from the target, and only once the car has stopped", () => {
    const g = setup();
    expect(g.patrols.send(2, [1, 2, 1], ONE)).toBe(true);
    const [car] = g.cars;
    expect(car.type).toBe(POLICE_CAR);
    expect([g.patrols.aboard(), g.patrols.drives(car), car.occupied]).toEqual([[0, 2, 1, 0, 0], true, true]);
    g.run(3);
    expect(g.out.length).toBe(0);
    g.run(12);
    expect(g.out.map((o) => o.tier)).toEqual([1, 2, 1]);
    expect([g.patrols.aboard(), g.patrols.drives(car), car.occupied]).toEqual([[0, 0, 0, 0, 0], false, false]);
    for (const { from } of g.out) {
      const post = from.post(g.target)!;
      expect(car.toLocal(from.at).x).toBeGreaterThan(car.type.half.x);
      expect(car.toLocal(post).x).toBeGreaterThan(car.type.half.x);
      expect(Math.hypot(post.x - g.target.x, post.z - g.target.z)).toBeGreaterThan(Math.hypot(car.x - g.target.x, car.z - g.target.z));
    }
  });
  test("while it is hacked the police do not drive it, and the crew gets out once it is over and it stands", () => {
    const g = setup();
    g.patrols.send(2, [1, 2, 1], ONE);
    g.run(1);
    const [car] = g.cars;
    for (let t = 0; t < 12; t += 1 / 60) expect(g.patrols.update(1 / 60, null, (c) => c === car).has(car)).toBe(false);
    expect([g.out.length, g.patrols.drives(car)]).toEqual([0, true]);
    g.run(0.5);
    expect(g.out.length).toBe(0); // it still rolls
    g.run(6);
    expect(g.out.map((o) => o.tier)).toEqual([1, 2, 1]);
  });
  test("the pickup comes from its star on", () => {
    const g = setup();
    g.patrols.send(PATROL.cars[1].fromStar, [1, 1, 1], ONE);
    expect(g.cars[0].type).toBe(POLICE_RANGER);
  });
  test("a car that blows up on its way takes the crew with it, once", () => {
    const g = setup();
    g.patrols.send(2, [1, 2, 3], ONE);
    g.run(1);
    g.cars[0].takeDamage(1e6);
    g.patrols.exploded(g.cars[0]);
    g.patrols.exploded(g.cars[0]);
    expect(g.lost).toEqual([1, 2, 3]);
    g.run(10);
    expect([g.out.length, g.patrols.aboard()]).toEqual([0, [0, 0, 0, 0, 0]]);
  });
  test("no more than maxNear whole cars around the player; a wreck makes room", () => {
    const g = setup();
    for (let i = 0; i < PATROL.maxNear; i++) {
      expect(g.patrols.send(2, [1, 1, 1], ONE)).toBe(true);
      g.run(15);
    }
    expect(g.patrols.send(2, [1, 1, 1], ONE)).toBe(false);
    g.cars[0].takeDamage(1e6);
    // it may still find its lane blocked, but the count is not what stops it
    g.cars[0].x += 1000;
    expect(g.patrols.send(2, [1, 1, 1], ONE)).toBe(true);
  });
  test("taken away far from the player and out of his sight, unless he drives it", () => {
    const g = setup();
    g.patrols.send(2, [1, 1, 1], ONE);
    g.run(15);
    const [car] = g.cars;
    g.target.x = car.x - PATROL.goneDistance - 5;
    g.run(0.1);
    expect(g.cars.length).toBe(1); // he looks at it
    g.facing.x = -1;
    g.run(0.1, car);
    expect(g.cars.length).toBe(1);
    g.run(0.1);
    expect(g.cars.length).toBe(0);
  });
});

describe("postBehind", () => {
  const car = new Car(POLICE_CAR, { x: 0, z: 0, yaw: 0 }); // its right is -X
  const post = postBehind(car, 1, ENEMIES[1].radius);
  test("good while the car is between them", () => {
    for (const p of [{ x: -15, z: 0 }, { x: -15, z: 12 }, { x: -1.5, z: -9 }]) expect(post(p)).not.toBeNull();
  });
  test("no use once the target gets around the car, or it is a wreck", () => {
    for (const p of [{ x: 5, z: 0 }, { x: 6, z: 8 }, { x: 6, z: -8 }]) expect(post(p)).toBeNull();
    const wreck = new Car(POLICE_CAR, { x: 0, z: 0, yaw: 0 });
    wreck.takeDamage(1e6);
    expect(postBehind(wreck, 1, 0.4)({ x: -15, z: 0 })).toBeNull();
  });
});
