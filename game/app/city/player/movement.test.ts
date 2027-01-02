import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { Car } from "../cars/car";
import { moveCars } from "../cars/motion";
import { PANAMERA, POLICE_CAR, POLICE_RANGER } from "../config/cars";
import { circle } from "../hacks/car-hacks";
import { PLAYER } from "../config/player";
import { createMovement } from "./movement";
import { NOT_CARRIED, surf } from "./surf";

const DT = 0.05; // the longest step movement takes
const WALK = DT * PLAYER.walkSpeed;

const make = (yaw = 0) => {
  const camera = new THREE.PerspectiveCamera();
  const m = createMovement(camera, []);
  m.enter(0, 0, yaw);
  return { m, camera };
};

describe("Movement", () => {
  test("forward walks along the view (yaw 0 looks down -Z)", () => {
    const { m } = make();
    m.update(DT, { forward: 1, strafe: 0, run: false });
    const [x, z] = m.position();
    expect(x).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(-WALK, 6);
  });
  test("strafe right goes +X at yaw 0", () => {
    const { m } = make();
    m.update(DT, { forward: 0, strafe: 1, run: false });
    expect(m.position()[0]).toBeCloseTo(WALK, 6);
  });
  test("a half-pushed stick walks at half speed", () => {
    const { m } = make();
    m.update(DT, { forward: 0.5, strafe: 0, run: false });
    expect(m.position()[1]).toBeCloseTo(-WALK / 2, 6);
  });
  test("diagonal keys are not faster than straight ones", () => {
    const { m } = make();
    m.update(DT, { forward: 1, strafe: 1, run: false });
    expect(Math.hypot(...m.position())).toBeCloseTo(WALK, 6);
  });
  test("follows the yaw and ignores the pitch", () => {
    const { m, camera } = make(Math.PI / 2); // looking down -X
    camera.rotation.x = -0.8; // looking down at the street
    m.update(DT, { forward: 1, strafe: 0, run: true });
    const [x, z] = m.position();
    expect(x).toBeCloseTo(-DT * PLAYER.runSpeed, 6);
    expect(z).toBeCloseTo(0, 6);
    expect(camera.position.y).toBe(PLAYER.eyeHeight);
  });
  test("speed() is what was really covered: it settles at the running speed and drops to 0 at a stop", () => {
    const { m } = make();
    const run = (forward: number) => {
      for (let i = 0; i < 60; i++) m.update(DT, { forward, strafe: 0, run: true });
    };
    run(1);
    expect(m.speed()).toBeCloseTo(PLAYER.runSpeed, 3);
    run(0);
    expect(m.speed()).toBeCloseTo(0, 3);
  });
  test("a shove slides him, fades out, and a new start forgets it", () => {
    const { m } = make();
    const still = { forward: 0, strafe: 0, run: false };
    m.shove(9, 0);
    for (let i = 0; i < 80; i++) m.update(DT, still);
    const [x, z] = m.position();
    expect(x).toBeGreaterThan(2.8);
    expect(x).toBeLessThan(3.01);
    expect(z).toBe(0);
    m.shove(9, 0);
    m.enter(0, 0, 0);
    m.update(DT, still);
    expect(m.position()).toEqual([0, 0]);
  });
});

describe("Movement with the super jump", () => {
  const J = PLAYER.jump;
  // A car standing across his way, 4 to 9 m ahead: walked into or jumped over
  const setup = (type = PANAMERA) => {
    const car = new Car(type, { x: 0, z: -6.5, yaw: 0 });
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, [], undefined, (p, r, reach) => car.hullTop > reach && car.pushOut(p, r), undefined, (p, reach) => car.topAt(p, reach) ?? 0);
    m.enter(0, 0, 0);
    const go = (s: number, intent: { forward: number; run: boolean }, until = () => false) => {
      for (let t = 0; t < s && !until(); t += 1 / 60) m.update(1 / 60, { strafe: 0, ...intent });
    };
    return { car, camera, m, go };
  };
  const RUN = { forward: 1, run: true };
  const WALKING = { forward: 1, run: false };
  const STILL = { forward: 0, run: false };

  test("a car stops him on foot", () => {
    const { m, go } = setup();
    go(3, RUN);
    expect(m.position()[1]).toBeGreaterThan(-4.01 + PLAYER.radius);
  });
  for (const type of [PANAMERA, POLICE_CAR, POLICE_RANGER]) {
    test(`he clears a ${type.model!.split("/").pop()} running, without being pushed aside`, () => {
      const { m, go } = setup(type);
      go(0.3, RUN);
      expect(m.jump()).toBe(true);
      go(2, RUN, () => !m.airborne());
      const [x, z] = m.position();
      expect(x).toBeCloseTo(0, 6);
      expect(z).toBeLessThan(-6.5 - type.half.z);
      expect(m.feet()).toBe(0);
    });
  }
  test("a walk is enough from beside it", () => {
    const { m, go } = setup();
    go(2, WALKING);
    m.jump();
    go(2, WALKING, () => !m.airborne());
    expect(m.position()[1]).toBeLessThan(-9);
  });
  test("he can stand on the roof, walk off it, and falls when the car drives away", () => {
    for (const leave of [true, false]) {
      const { car, camera, m, go } = setup();
      go(2, WALKING);
      m.jump();
      go(1.2, WALKING, () => m.position()[1] < -6);
      go(2, STILL, () => !m.airborne());
      go(0.5, STILL);
      expect(m.feet()).toBeGreaterThanOrEqual(car.hullTop);
      expect(camera.position.y).toBeCloseTo(m.feet() + PLAYER.eyeHeight);
      if (leave) car.x += 30;
      go(2, leave ? STILL : RUN);
      expect(m.feet()).toBe(0);
    }
  });
  test("walls stop him at any height, and he cannot turn round in the air", () => {
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, [{ x0: -5, x1: 5, z0: -5, z1: -4.4 }]);
    m.enter(0, 0, 0);
    m.jump();
    for (let i = 0; i < 90; i++) {
      m.update(1 / 60, { forward: 1, strafe: 0, run: true });
      expect(m.position()[1]).toBeGreaterThan(-4.4);
    }
    m.enter(0, 20, 0);
    m.update(1 / 60, { forward: 1, strafe: 0, run: true });
    m.jump();
    m.update(1 / 60, { forward: 1, strafe: 0, run: true });
    const before = m.position()[1];
    m.update(1 / 60, { forward: -1, strafe: 0, run: true });
    expect(m.position()[1]).toBeLessThan(before); // still going ahead
  });
  test("a new start puts him on the street", () => {
    const { m, camera } = setup();
    m.jump();
    m.update(0.05, { forward: 0, strafe: 0, run: false });
    expect(camera.position.y).toBeGreaterThan(PLAYER.eyeHeight);
    m.enter(0, 0, 0);
    expect([camera.position.y, m.airborne()]).toEqual([PLAYER.eyeHeight, false]);
    expect(J.height).toBeGreaterThan(POLICE_RANGER.hitbox[1].y + 1); // over the highest car
  });
});

describe("surfing on a car", () => {
  const F = 1 / 60;
  const STILL = { forward: 0, strafe: 0, run: false };
  // He stands on the roof; each step the car drives and then he moves, like in the game
  const setup = (type = PANAMERA) => {
    const car = new Car(type, { x: 0, z: 0, yaw: 0 });
    const camera = new THREE.PerspectiveCamera();
    const m = createMovement(camera, [], undefined, (p, r, reach) => car.hullTop > reach && car.pushOut(p, r), undefined, (p, reach) => car.topAt(p, reach) ?? 0);
    m.enter(0, 6, 0);
    m.jump();
    for (let i = 0; i < 30; i++) m.update(F, STILL);
    m.nudge(0, -6);
    for (let i = 0; i < 90; i++) m.update(F, STILL);
    const go = (s: number, pedals: "ahead" | "circle") => {
      for (let t = 0; t < s; t += F) {
        const carried = !m.airborne() && car.topAt(camera.position, m.feet() + 0.05) !== null ? surf(car, camera.position) : null;
        moveCars(F, [car], [], new Map([[car, pedals === "circle" ? circle(car) : { throttle: 1, steer: 0, handbrake: false }]]));
        m.carry(carried?.() ?? NOT_CARRIED, F);
        m.update(F, STILL);
      }
    };
    return { car, camera, m, go };
  };

  test("he keeps his place while the car speeds up and while it circles, hacked", () => {
    for (const type of [PANAMERA, POLICE_CAR, POLICE_RANGER])
      for (const way of ["ahead", "circle"] as const) {
        const { car, camera, m, go } = setup(type);
        const roof = m.feet();
        expect(roof).toBeGreaterThan(1.2);
        camera.rotation.y = 1; // he looks to the side
        camera.rotation.x = -0.2;
        const before = car.toLocal(camera.position);
        const { yaw } = car;
        go(3, way);
        const after = car.toLocal(camera.position);
        expect(Math.hypot(car.x, car.z) + Math.abs(car.yaw)).toBeGreaterThan(4);
        expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
        expect(m.feet()).toBe(roof);
        expect(m.speed()).toBeGreaterThan(5); // as hard to hit as a runner
        expect(Math.cos(camera.rotation.y - 1 - (car.yaw - yaw))).toBeCloseTo(1, 6); // the view turns with the car
        expect([camera.rotation.x, camera.rotation.z]).toEqual([-0.2, 0]); // and stays level
      }
  });
  test("a jump keeps the speed of the car, so he can come down on it again", () => {
    const { car, m, go } = setup();
    go(1.5, "ahead");
    const z = m.position()[1];
    const { speed } = car;
    expect(speed).toBeGreaterThan(6);
    m.jump();
    go(0.3, "ahead");
    expect(m.airborne()).toBe(true);
    expect(m.position()[1] - z).toBeGreaterThan(speed * 0.3 * 0.6);
  });
});

describe("roofs", () => {
  const STILL = { forward: 0, strafe: 0, run: false };
  const RUN = { forward: 1, strafe: 0, run: true };
  const house = (z0: number, z1: number, top: number) => ({ x0: -5, x1: 5, z0, z1, top });
  // He starts at z = 0, looking down -Z at the houses.
  const setup = (...houses: ReturnType<typeof house>[]) => {
    const m = createMovement(new THREE.PerspectiveCamera(), houses);
    m.enter(0, 0, 0);
    const go = (s: number, intent: typeof RUN, until = () => false) => {
      for (let t = 0; t < s && !until(); t += 1 / 60) m.update(1 / 60, intent);
    };
    return { m, go };
  };
  test("on foot a house is a wall", () => {
    const { m, go } = setup(house(-20, -5, 3));
    go(3, RUN);
    expect([m.position()[1], m.feet()]).toEqual([-5 + PLAYER.radius, 0]);
  });
  for (const top of [3, 4]) {
    test(`the super jump gets him onto a house of ${top} m, and he walks off its far side`, () => {
      const { m, go } = setup(house(-20, -4, top));
      m.jump();
      go(3, RUN, () => !m.airborne());
      expect(m.feet()).toBe(top);
      go(0.5, RUN);
      expect([m.feet(), m.airborne()]).toEqual([top, false]);
      go(3, RUN, () => m.airborne());
      expect(m.position()[1]).toBeLessThan(-20); // nothing pushed him off early
      go(2, STILL, () => !m.airborne());
      expect(m.feet()).toBe(0);
    });
  }
  test("a house of 5 m is too high from the street, but not from the roof of a lower one across an alley", () => {
    const { m, go } = setup(house(-20, -4, 5));
    m.jump();
    go(3, RUN);
    expect(m.feet()).toBe(0);
    const b = setup(house(-14, -4, 3), house(-30, -18, 5));
    b.m.jump();
    b.go(3, RUN, () => !b.m.airborne());
    b.go(3, RUN, () => b.m.position()[1] < -13);
    b.m.jump();
    b.go(3, RUN, () => !b.m.airborne());
    expect(b.m.feet()).toBe(5);
  });
  test("a small step between two roofs needs no jump, a higher one is a wall", () => {
    const { m, go } = setup(house(-10, -4, 3), house(-16, -10, 3.5), house(-30, -16, 5));
    m.jump();
    go(3, RUN, () => !m.airborne());
    go(3, RUN);
    expect(m.feet()).toBe(3.5);
    expect(m.position()[1]).toBeCloseTo(-16 + PLAYER.radius, 6);
  });
});
