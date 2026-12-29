import { describe, expect, test } from "bun:test";
import { resolveSettings } from "./settings";

describe("resolveSettings", () => {
  test("a touch screen starts on low at 720p, a mouse on max at native", () => {
    expect(resolveSettings("", true, null)).toEqual({ quality: "low", resolution: "720p", stats: false, qualityForced: false, off: [], map: "downtown", firstPerson: false });
    expect(resolveSettings("", false, null)).toEqual({ quality: "max", resolution: "native", stats: false, qualityForced: false, off: [], map: "downtown", firstPerson: false });
  });

  test("what the player saved beats the device default", () => {
    const s = resolveSettings("", true, JSON.stringify({ quality: "medium", resolution: "720p", stats: true }));
    expect(s).toEqual({ quality: "medium", resolution: "720p", stats: true, qualityForced: false, off: [], map: "downtown", firstPerson: false });
  });

  test("the URL beats what is saved", () => {
    const s = resolveSettings("?mode=fps&quality=high&stats", true, JSON.stringify({ quality: "low" }));
    expect(s.quality).toBe("high");
    expect(s.qualityForced).toBe(true);
    expect(s.stats).toBe(true);
    expect(s.firstPerson).toBe(true);
  });

  test("?off= takes a list of effects and skips unknown ones", () => {
    expect(resolveSettings("?off=post,toString,pbr", true, null).off).toEqual(["post", "pbr"]);
  });

  test("unknown or damaged values fall back to the defaults", () => {
    expect(resolveSettings("?quality=ultra", true, "{oops").quality).toBe("low");
    expect(resolveSettings("", false, "null").quality).toBe("max");
    expect(resolveSettings("", false, JSON.stringify({ quality: 3, resolution: "9000p" }))).toMatchObject({ quality: "max", resolution: "native" });
  });

  test("the URL chooses the map, and a saved or unknown one does not count", () => {
    expect(resolveSettings("?map=suburb", false, null).map).toBe("suburb");
    expect(resolveSettings("?map=toString", false, null).map).toBe("downtown");
    expect(resolveSettings("", false, JSON.stringify({ map: "suburb" })).map).toBe("downtown");
  });
});
