import { describe, expect, test } from "bun:test";
import { resolveSettings } from "./settings";

describe("resolveSettings", () => {
  test("a touch screen starts on low at 360p, a mouse on high at native", () => {
    expect(resolveSettings("", true, null)).toEqual({ quality: "low", resolution: "360p", stats: false, qualityForced: false });
    expect(resolveSettings("", false, null)).toEqual({ quality: "high", resolution: "native", stats: false, qualityForced: false });
  });

  test("what the player saved beats the device default", () => {
    const s = resolveSettings("", true, JSON.stringify({ quality: "medium", resolution: "720p", stats: true }));
    expect(s).toEqual({ quality: "medium", resolution: "720p", stats: true, qualityForced: false });
  });

  test("the URL beats what is saved", () => {
    const s = resolveSettings("?mode=fps&quality=high&stats", true, JSON.stringify({ quality: "low" }));
    expect(s.quality).toBe("high");
    expect(s.qualityForced).toBe(true);
    expect(s.stats).toBe(true);
  });

  test("unknown or damaged values fall back to the defaults", () => {
    expect(resolveSettings("?quality=ultra", true, "{oops").quality).toBe("low");
    expect(resolveSettings("", false, "null").quality).toBe("high");
    expect(resolveSettings("", false, JSON.stringify({ quality: 3, resolution: "9000p" }))).toMatchObject({ quality: "high", resolution: "native" });
  });
});
