import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolveSettings } from "../game/settings";
import { LEVELS, levelUrl } from "./levels";

describe("the levels of the menu", () => {
  test("each opens its own map in first person", () => {
    for (const level of LEVELS) {
      const { search } = new URL(levelUrl(level), "http://localhost");
      expect(resolveSettings(search, false, null).map).toBe(level.map);
      expect(new URLSearchParams(search).get("mode")).toBe("fps");
    }
    expect(new Set(LEVELS.map((l) => l.map)).size).toBe(LEVELS.length);
  });
  test("each has its picture", () => {
    for (const { picture } of LEVELS) expect(existsSync(`${import.meta.dir}/../../../public${picture}`)).toBe(true);
  });
});
