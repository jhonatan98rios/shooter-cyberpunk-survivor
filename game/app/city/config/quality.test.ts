import { describe, expect, test } from "bun:test";
import { pickQuality, QUALITY_TIERS } from "./quality";

describe("pickQuality", () => {
  test("a mouse gets high, a touch screen gets low", () => {
    expect(pickQuality("", false).name).toBe("high");
    expect(pickQuality("", true).name).toBe("low");
  });

  test("the URL overrides the device", () => {
    expect(pickQuality("?quality=low", false).name).toBe("low");
    expect(pickQuality("?mode=fps&quality=high", true).name).toBe("high");
  });

  test("an unknown value is ignored", () => {
    expect(pickQuality("?quality=ultra", true).name).toBe("low");
    expect(pickQuality("?quality=ultra", false).name).toBe("high");
  });

  test("low is never more expensive than high", () => {
    const { low, high } = QUALITY_TIERS;
    expect(low.pixelRatioMax).toBeLessThanOrEqual(high.pixelRatioMax);
    expect(low.msaaSamples).toBeLessThanOrEqual(high.msaaSamples);
    expect(low.shadowMap).toBeLessThanOrEqual(high.shadowMap);
    expect(low.lightSpots).toBeLessThanOrEqual(high.lightSpots);
    expect(low.lightPoints).toBeLessThanOrEqual(high.lightPoints);
    expect(Number(low.outline)).toBeLessThanOrEqual(Number(high.outline));
    expect(Number(low.puddles)).toBeLessThanOrEqual(Number(high.puddles));
  });
});
