import { expect, test } from "bun:test";
import { TOUCH, TOUCH_PADS } from "./player";

type Id = keyof typeof TOUCH_PADS;
const ids = Object.keys(TOUCH_PADS) as Id[];
const radius = (id: Id) => (id === "fire" ? TOUCH.fireButton : TOUCH.button) / 2;
const gap = (a: Id, b: Id) => Math.hypot(TOUCH_PADS[a][0] - TOUCH_PADS[b][0], TOUCH_PADS[a][1] - TOUCH_PADS[b][1]) - radius(a) - radius(b);

test("Fire has room around it", () => {
  for (const id of ids) if (id !== "fire") expect(gap("fire", id)).toBeGreaterThanOrEqual(26);
});

test("no two buttons touch", () => {
  for (const a of ids) for (const b of ids) if (a < b) expect(gap(a, b)).toBeGreaterThanOrEqual(12);
});

test("all fit in a phone 330 px high, under the stars", () => {
  for (const id of ids) {
    expect(TOUCH_PADS[id][1] + radius(id)).toBeLessThanOrEqual(286);
    expect(Math.min(...TOUCH_PADS[id]) - radius(id)).toBeGreaterThanOrEqual(20);
  }
});
