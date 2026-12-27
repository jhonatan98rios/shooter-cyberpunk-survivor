import { describe, expect, test } from "bun:test";
import { EFFECTS, pixelRatioFor, QUALITY_NAMES, QUALITY_TIERS, qualityWithout, type EffectName } from "./quality";

describe("quality tiers", () => {
  test("a lower tier is never more expensive than the next one", () => {
    const tiers = QUALITY_NAMES.map((n) => QUALITY_TIERS[n]); // cheapest first
    for (let i = 1; i < tiers.length; i++) {
      const [a, b] = [tiers[i - 1], tiers[i]];
      for (const k of ["msaaSamples", "shadowMap", "lightSpots", "lightPoints", "accents", "viewDistance", "lodDistance", "haze", "rain"] as const) {
        expect(a[k]).toBeLessThanOrEqual(b[k]);
      }
      expect(Number(a.outline)).toBeLessThanOrEqual(Number(b.outline));
    }
  });

  test("only max has puddles: they need the mirror, which costs an extra render", () => {
    expect(QUALITY_NAMES.filter((n) => QUALITY_TIERS[n].puddles)).toEqual(["max"]);
  });

  test("it rains on every tier but low, which has nothing to spare", () => {
    expect(QUALITY_NAMES.filter((n) => QUALITY_TIERS[n].rain > 0)).toEqual(["medium", "high", "max"]);
  });

  test("the fog hides everything by the view distance, so nothing pops in", () => {
    for (const q of Object.values(QUALITY_TIERS)) {
      const left = Math.exp(-((q.fogDensity * q.viewDistance) ** 2)); // share of a surface's own colour
      expect(left).toBeLessThan(0.02);
    }
  });
});

describe("qualityWithout", () => {
  test("switches off the named parts and leaves the tier itself alone", () => {
    const q = qualityWithout("high", ["post", "lights"]);
    expect(q).toMatchObject({ name: "high", post: "none", lightSpots: 0, lightPoints: 0, accents: 0 });
    expect(QUALITY_TIERS.high.post).toBe("lite");
    expect(qualityWithout("low", Object.keys(EFFECTS) as EffectName[])).toEqual(QUALITY_TIERS.low);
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
