import { describe, expect, test } from "bun:test";
import { rectFromCentre } from "./collision";
import { Pushback } from "./pushback";

const run = (push: Pushback, p: { x: number; z: number }, dt = 1 / 60, rects = [] as ReturnType<typeof rectFromCentre>[]) => {
  for (let t = 0; t < 4; t += dt) push.step(p, 0.4, rects, dt);
  return p;
};
const shove = (vx: number, vz: number) => {
  const push = new Pushback();
  push.add(vx, vz);
  return push;
};

describe("Pushback", () => {
  test("carries him along the shove, then stops", () => {
    const push = shove(12, 0);
    const p = run(push, { x: 0, z: 0 });
    expect(p.x).toBeGreaterThan(3.8);
    expect(p.x).toBeLessThan(4.01);
    expect(p.z).toBe(0);
    expect(push.active).toBe(false);
  });
  test("goes as far with slow frames as with fast ones", () => {
    expect(run(shove(12, 0), { x: 0, z: 0 }, 0.05).x).toBeCloseTo(run(shove(12, 0), { x: 0, z: 0 }, 1 / 120).x, 1);
  });
  test("a thin wall stops the strongest shove", () => {
    expect(run(shove(60, 0), { x: 0, z: 0 }, 0.05, [rectFromCentre(5, 0, 0.3, 20)]).x).toBeLessThan(5);
  });
  test("shoves add up", () => {
    const push = shove(6, 0);
    push.add(6, 0);
    expect(run(push, { x: 0, z: 0 }).x).toBeCloseTo(run(shove(12, 0), { x: 0, z: 0 }).x);
  });
  test("nothing happens without one", () => {
    expect(run(new Pushback(), { x: 1, z: 2 })).toEqual({ x: 1, z: 2 });
  });
});
