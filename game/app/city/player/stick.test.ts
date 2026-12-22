import { describe, expect, test } from "bun:test";
import { createStick, look, stickEnd, stickMove, stickStart } from "./stick";

const CFG = { radius: 50, deadzone: 0.1, follow: false };
const FOLLOW = { ...CFG, follow: true };

describe("move stick", () => {
  test("the centre is where the finger lands", () => {
    const s = createStick();
    stickStart(s, 7, 120, 300);
    expect([s.id, s.baseX, s.baseY, s.x, s.y]).toEqual([7, 120, 300, 0, 0]);
  });
  test("dragging up is forward, right is strafe right, full at the radius", () => {
    const s = createStick();
    stickStart(s, 1, 100, 100);
    stickMove(s, 100, 50, CFG);
    expect(s.x).toBeCloseTo(0, 6);
    expect(s.y).toBeCloseTo(1, 6);
    stickMove(s, 150, 100, CFG);
    expect(s.x).toBeCloseTo(1, 6);
    expect(s.y).toBeCloseTo(0, 6);
  });
  test("inside the dead zone nothing moves, past it the output starts at 0", () => {
    const s = createStick();
    stickStart(s, 1, 0, 0);
    stickMove(s, 4, 0, CFG); // 0.08 of the radius
    expect(s.x).toBe(0);
    stickMove(s, 27.5, 0, CFG); // 0.55: halfway between the dead zone and the edge
    expect(s.x).toBeCloseTo(0.5, 6);
  });
  test("the output never passes 1 and the knob stays on the rim", () => {
    const s = createStick();
    stickStart(s, 1, 0, 0);
    stickMove(s, 300, 400, CFG);
    expect(Math.hypot(s.x, s.y)).toBeCloseTo(1, 6);
    expect(Math.hypot(s.knobX, s.knobY)).toBeCloseTo(50, 6);
    expect([s.baseX, s.baseY]).toEqual([0, 0]); // fixed centre
  });
  test("with follow on, the centre is pulled along past the radius", () => {
    const s = createStick();
    stickStart(s, 1, 0, 0);
    stickMove(s, 200, 0, FOLLOW);
    expect(s.baseX).toBeCloseTo(150, 6);
    expect(s.x).toBeCloseTo(1, 6);
    // turning back now reverses after only crossing the new centre
    stickMove(s, 100, 0, FOLLOW);
    expect(s.x).toBeCloseTo(-1, 6);
    expect(s.baseX).toBeCloseTo(150, 6);
  });
  test("releasing stops the player and frees the finger", () => {
    const s = createStick();
    stickStart(s, 3, 10, 10);
    stickMove(s, 10, -40, CFG);
    stickEnd(s);
    expect([s.id, s.x, s.y]).toEqual([-1, 0, 0]);
  });
});

describe("drag to look", () => {
  test("right turns right (yaw down), up looks up", () => {
    const r = look(0, 0, 100, -100, 0.01, 1.5);
    expect(r.yaw).toBeCloseTo(-1, 6);
    expect(r.pitch).toBeCloseTo(1, 6);
  });
  test("pitch is clamped, yaw is not", () => {
    const r = look(0, 0, -1000, 1000, 0.01, 1.5);
    expect(r.yaw).toBeCloseTo(10, 6);
    expect(r.pitch).toBe(-1.5);
  });
});
