import { describe, expect, test } from "bun:test";
import { Car } from "../cars/car";
import { BIKE } from "../config/bikes";
import { OLD_CAR, OLD_TRUCK, type CarType } from "../config/cars";
import { URUBU } from "../config/machines";
import { mulberry32 } from "../core/math";
import { NAV } from "../maps/desert/plan";
import { clash } from "./car-clash";
import { RiderBrain } from "./rider-brain";
import { RiderChase } from "./rider-chase";

const DT = 1 / 60;
const F = URUBU.flank;

// n of them behind a car that drives on over open ground. steer: -1..1, what the player does.
function chase(type: CarType, n: number, speed: number, seconds: number, steer: (t: number, car: Car, riders: RiderBrain[]) => number = () => 0) {
  const car = Object.assign(new Car(type, { x: 0, z: 0, yaw: 0 }), { vz: speed });
  const turns = new RiderChase();
  const riders = Array.from({ length: n }, (_, i) => new RiderBrain(NAV, { x: (i % 3) * 5 - 5, z: -30 - i * 5 }, car, { health: 1, damage: 1 }, mulberry32(i + 1)));
  const log = { attacks: [] as number[], sides: new Set<number>(), hits: 0, kills: 0, knocks: 0, inside: 0, most: 0, near: 0 };
  let before = new Set<RiderBrain>();
  for (let t = 0; t < seconds; t += DT) {
    car.drive(DT, { throttle: car.speed < speed ? 1 : 0, steer: steer(t, car, riders), handbrake: false });
    turns.update(DT, riders, car, () => true);
    const now = new Set(riders.filter((b) => b.mode === "swerve"));
    for (const b of now) if (!before.has(b)) {
      log.attacks.push(t);
      log.sides.add(Math.sign(car.toLocal(b).x));
    }
    before = now;
    log.most = Math.max(log.most, now.size);
    for (const b of [...riders]) {
      b.update(DT, { prey: { x: car.x, z: car.z, vx: car.vx, vz: car.vz }, sees: true, others: riders, rects: [], car });
      const c = b.down ? null : clash(car, b, DT, b.mode === "flank");
      if (c?.kind === "attack" && !b.glancing) {
        log.hits++;
        b.glance(c.out);
      } else if (c && c.kind !== "attack") {
        log[c.kind === "kill" ? "kills" : "knocks"]++;
        riders.splice(riders.indexOf(b), 1);
      }
      car.pushOut(b, URUBU.radius);
      if (car.distanceTo(b) === 0) log.inside++;
    }
    if (t > seconds / 2) log.near += (riders.filter((b) => Math.hypot(b.x - car.x, b.z - car.z) < 25).length * DT) / (seconds / 2);
  }
  return { car, riders, log };
}

describe("the Urubus chase who drives fast", () => {
  for (const [name, type] of [["an old car", OLD_CAR], ["a truck", OLD_TRUCK], ["a motorcycle", BIKE]] as const)
    test(`they keep up with ${name} at full speed, and attack it from both sides, one after the other`, () => {
      const { log, riders } = chase(type, 6, type.maxSpeed, 40);
      expect(log.near).toBeGreaterThan(4);
      expect([...log.sides].sort()).toEqual([-1, 1]);
      expect(log.hits).toBeGreaterThan(5);
      for (let i = 1; i < log.attacks.length; i++) expect(log.attacks[i] - log.attacks[i - 1]).toBeGreaterThanOrEqual(F.every - DT);
      expect([log.most, log.inside, log.kills, log.knocks, riders.length]).toEqual([1, 0, 0, 0, 6]);
    });
  test("they share both sides", () => {
    const { riders } = chase(OLD_CAR, 6, 18, 15);
    const left = riders.filter((b) => b.lane?.side === 1).length;
    expect([left, riders.length - left]).toEqual([3, 3]);
  });
  test("whoever steers into them gets rid of them", () => {
    const at = (_: number, car: Car, riders: RiderBrain[]) => {
      const l = riders.map((b) => car.toLocal(b)).filter((l) => Math.abs(l.z) < 5).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      return l ? -Math.sign(l.x) : 0;
    };
    const { log } = chase(OLD_CAR, 6, 20, 30, at);
    expect(log.kills).toBeGreaterThan(1);
  });
  test("there are no columns while he stands or drives slowly, or is not in a car", () => {
    const turns = new RiderChase();
    const car = new Car(OLD_CAR, { x: 0, z: 0, yaw: 0 });
    const b = new RiderBrain(NAV, { x: 0, z: -20 }, car, { health: 1, damage: 1 });
    const lane = (speed: number, c: Car | null = car) => {
      car.vz = speed;
      turns.update(DT, [b], c, () => true);
      return b.lane;
    };
    expect([lane(0), lane(F.from - 1)]).toEqual([null, null]);
    expect(lane(F.from + 1)).not.toBeNull();
    expect(lane(F.from - 1)).not.toBeNull(); // he only slows down for a moment
    expect(lane(F.until - 1)).toBeNull();
    lane(F.from + 1);
    expect(lane(20, null)).toBeNull();
  });
  test("one who comes from ahead charges at him head on", () => {
    const turns = new RiderChase();
    const car = Object.assign(new Car(OLD_CAR, { x: 0, z: 0, yaw: 0 }), { vz: 20 });
    const b = new RiderBrain(NAV, { x: 0, z: 50 }, car, { health: 1, damage: 1 });
    turns.update(DT, [b], car, () => true);
    b.update(DT, { prey: { x: 0, z: 0, vx: 0, vz: 20 }, sees: true, others: [b], rects: [], car });
    expect([b.lane, b.mode]).toEqual([null, "charge"]);
  });
});
