import { describe, expect, test } from "bun:test";
import { MENU } from "../config/menu";
import { RENDER } from "../config/render";
import { mulberry32 } from "../core/math";
import { createStorm } from "./storm";

const S = RENDER.storm;
const DT = 1 / 30;

// Plays ten minutes and notes the time of every event.
function play() {
  const storm = createStorm(mulberry32(5));
  const flashes: { t: number; far: number }[] = [];
  const thunders: { t: number; far: number }[] = [];
  for (let t = 0; t < 600; t += DT) {
    const e = storm.update(DT);
    if (e.flash) flashes.push({ t, far: e.flash.far });
    if (e.thunder) thunders.push({ t, far: e.thunder.far });
  }
  return { flashes, thunders };
}

describe("createStorm", () => {
  test("flashes stay rare: never two in a row", () => {
    const { flashes } = play();
    expect(flashes.length).toBeGreaterThan(5);
    for (let i = 1; i < flashes.length; i++) {
      const gap = flashes[i].t - flashes[i - 1].t;
      expect(gap).toBeGreaterThan(S.every[0] - 0.1);
      expect(gap).toBeLessThan(S.every[1] + 0.1);
    }
  });

  test("another timing changes how often it flashes", () => {
    const storm = createStorm(mulberry32(5), MENU.storm);
    const at: number[] = [];
    for (let t = 0; t < 600; t += DT) if (storm.update(DT).flash) at.push(t);
    expect(at[0]).toBeLessThan(MENU.storm.first[1] + 0.1);
    for (let i = 1; i < at.length; i++) {
      expect(at[i] - at[i - 1]).toBeGreaterThan(MENU.storm.every[0] - 0.1);
      expect(at[i] - at[i - 1]).toBeLessThan(MENU.storm.every[1] + 0.1);
    }
  });

  test("every flash has one thunder, later the further away it was", () => {
    const { flashes, thunders } = play();
    thunders.forEach((thunder, i) => {
      expect(thunder.far).toBe(flashes[i].far);
      expect(thunder.t - flashes[i].t).toBeCloseTo(S.delay[0] + (S.delay[1] - S.delay[0]) * thunder.far, 0);
    });
    expect(flashes.length - thunders.length).toBeLessThanOrEqual(1);
  });

  test("a pause holds it: no time played, nothing happens", () => {
    const storm = createStorm(mulberry32(5));
    storm.strike();
    for (let i = 0; i < 10000; i++) expect(storm.update(0)).toEqual({ flash: null, thunder: null });
  });

  test("it stays above the horizon", () => {
    const storm = createStorm(mulberry32(9));
    for (let i = 0; i < 200; i++) expect(storm.strike().height).toBeGreaterThan(0.1);
  });
});
