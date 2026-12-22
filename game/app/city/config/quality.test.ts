import { describe, expect, test } from "bun:test";
import { pixelRatioFor, QUALITY_NAMES, QUALITY_TIERS } from "./quality";

describe("quality tiers", () => {
  test("a lower tier is never more expensive than the next one", () => {
    const tiers = QUALITY_NAMES.map((n) => QUALITY_TIERS[n]); // low, medium, high
    for (let i = 1; i < tiers.length; i++) {
      const [a, b] = [tiers[i - 1], tiers[i]];
      for (const k of ["msaaSamples", "shadowMap", "lightSpots", "lightPoints", "accents", "viewDistance", "lodDistance"] as const) {
        expect(a[k]).toBeLessThanOrEqual(b[k]);
      }
      expect(Number(a.outline)).toBeLessThanOrEqual(Number(b.outline));
    }
  });

  test("the fog hides everything by the view distance, so nothing pops in", () => {
    for (const q of Object.values(QUALITY_TIERS)) {
      const left = Math.exp(-((q.fogDensity * q.viewDistance) ** 2)); // share of a surface's own colour
      expect(left).toBeLessThan(0.02);
    }
  });
});

describe("pixelRatioFor", () => {
  test("renders the chosen number of lines on the short side", () => {
    expect(pixelRatioFor("360p", 890, 411, 2.625) * 411).toBeCloseTo(360);
    expect(pixelRatioFor("540p", 411, 890, 2.625) * 411).toBeCloseTo(540); // upright
  });

  test("never goes past the screen or past 2x", () => {
    expect(pixelRatioFor("720p", 800, 400, 1)).toBe(1);
    expect(pixelRatioFor("native", 890, 411, 2.625)).toBe(2);
    expect(pixelRatioFor("native", 1920, 1080, 1.1)).toBe(1.1);
  });
});
