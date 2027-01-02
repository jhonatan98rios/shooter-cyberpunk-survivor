import { describe, expect, test } from "bun:test";
import { PANAMERA, POLICE_CAR, POLICE_RANGER } from "../config/cars";
import { OFFICER } from "../config/enemies";
import { PATROL } from "../config/patrols";
import { rectFromCentre } from "../core/collision";
import { AV2_Z, ASPHALT, FENCES, LOTS, NAV } from "../maps/downtown/plan";
import { footprint } from "../maps/lot";
import { Car } from "./car";
import { moveCars } from "./motion";
import { parkingSpots } from "../maps/downtown/parking";
import { arrival, Pilot } from "./pilot";

const RECTS = [...LOTS.map(footprint), ...FENCES.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz))];
const HIDE = OFFICER.spawn.hideAngle;
const parked = () => parkingSpots(PANAMERA).map((s) => new Car(PANAMERA, s));

// Brings a car to `target` and plays until it stops.
function come(type: typeof POLICE_CAR, target: { x: number; z: number }, facing: { x: number; z: number }, others = parked(), extra: Car[] = []) {
  const from = arrival(NAV, type, target, facing, HIDE, RECTS, others);
  if (!from) return null;
  const car = new Car(type, from.pose);
  car.vx = Math.sin(car.yaw) * PATROL.cruise;
  car.vz = Math.cos(car.yaw) * PATROL.cruise;
  const cars = [...others, ...extra, car];
  const pilot = new Pilot(from.lane);
  let t = 0;
  for (; t < 30 && pilot.phase !== "stopped"; t += 1 / 60) moveCars(1 / 60, cars, RECTS, new Map([[car, pilot.update(car, target, cars, 1 / 60)]]));
  return { car, from, pilot, t };
}

describe("Pilot", () => {
  const streets = [
    { name: "avenue, looking east", target: { x: -100, z: 5 }, facing: { x: 1, z: 0 } },
    { name: "avenue, looking west", target: { x: 100, z: -10 }, facing: { x: -1, z: 0 } },
    { name: "second avenue", target: { x: 80, z: AV2_Z + 14 }, facing: { x: 1, z: 0.4 } },
    { name: "connector", target: { x: 220, z: 45 }, facing: { x: 0, z: -1 } },
  ];
  for (const type of [POLICE_CAR, POLICE_RANGER]) {
    for (const { name, target, facing } of streets) {
      test(`${type.model!.split("/").pop()}, ${name}: stops across the road, right side to the target`, () => {
        const r = come(type, target, facing)!;
        expect(r).not.toBeNull();
        expect(r.t).toBeLessThan(15);
        const { axis, dir } = r.from.lane;
        const gap = dir * (axis === "x" ? target.x - r.car.x : target.z - r.car.z);
        expect(gap).toBeGreaterThan(11);
        expect(gap).toBeLessThan(22);
        // turned left (counterclockwise) by a quarter
        expect(Math.abs(r.car.yaw - r.from.pose.yaw - Math.PI / 2)).toBeLessThan(0.2);
        const seen = r.car.toLocal(target); // x: to its left
        expect(seen.x).toBeLessThan(0);
        expect(r.car.hp).toBe(type.health); // touched nothing on its way
        for (const c of r.car.circles()) expect(ASPHALT.some((a) => c.x > a.x0 && c.x < a.x1 && c.z > a.z0 && c.z < a.z1)).toBe(true);
      });
    }
  }
  test("the turn is abrupt: done within 2.5 s of the handbrake", () => {
    const target = { x: -100, z: 5 };
    const from = arrival(NAV, POLICE_CAR, target, { x: 1, z: 0 }, HIDE, RECTS, [])!;
    const car = new Car(POLICE_CAR, from.pose);
    const pilot = new Pilot(from.lane);
    let t = 0;
    for (let i = 0; i < 3000 && pilot.phase !== "stopped"; i++) {
      moveCars(1 / 60, [car], [], new Map([[car, pilot.update(car, target, [car], 1 / 60)]]));
      if (pilot.phase === "swerve") t += 1 / 60;
    }
    expect(pilot.phase).toBe("stopped");
    expect(t).toBeLessThan(2.5);
  });
  test("a wreck in its lane: it stops before it and does not crash into it", () => {
    const target = { x: -100, z: 5 };
    const lane = arrival(NAV, POLICE_CAR, target, { x: 1, z: 0 }, HIDE, RECTS, [])!.lane;
    const wreck = new Car(PANAMERA, { x: -45, z: lane.centre, yaw: 0 }); // it got there after the car set off
    const r = come(POLICE_CAR, target, { x: 1, z: 0 }, [], [wreck])!;
    expect(r.pilot.phase).toBe("stopped");
    expect(r.car.x).toBeGreaterThan(-45);
  });
  test("a target that got behind it still faces its right side", () => {
    const lane = { axis: "x", dir: 1, centre: 6.5, end: 400 } as const;
    const car = new Car(POLICE_CAR, { x: 0, z: 6.5, yaw: Math.PI / 2 });
    car.vx = PATROL.cruise;
    const pilot = new Pilot(lane);
    const target = { x: -20, z: 0 };
    for (let i = 0; i < 300; i++) moveCars(1 / 60, [car], [], new Map([[car, pilot.update(car, target, [car], 1 / 60)]]));
    expect(pilot.phase).toBe("stopped");
    expect(car.toLocal(target).x).toBeLessThan(0);
  });
});

describe("arrival", () => {
  test("comes from ahead, far away, when there is room", () => {
    const a = arrival(NAV, POLICE_CAR, { x: 0, z: 0 }, { x: 1, z: 0 }, HIDE, RECTS, [])!;
    expect(a.pose.x).toBe(PATROL.from.ahead[0]);
    expect(a.lane.dir).toBe(-1);
  });
  test("comes from behind when the road ends ahead", () => {
    const a = arrival(NAV, POLICE_CAR, { x: 400, z: 0 }, { x: 1, z: 0 }, HIDE, RECTS, [])!;
    expect(a.pose.x).toBe(400 - PATROL.from.behind[0]);
  });
  test("nowhere to come from: null", () => {
    const wall = [-9, -6, -3, 0, 3, 6, 9].flatMap((z) => [-60, 60].map((x) => new Car(PANAMERA, { x, z, yaw: 0 })));
    expect(arrival(NAV, POLICE_CAR, { x: 0, z: 0 }, { x: 1, z: 0 }, HIDE, RECTS, wall)).toBeNull();
  });
});
