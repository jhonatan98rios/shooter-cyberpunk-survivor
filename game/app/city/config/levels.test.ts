import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolveSettings } from "../game/settings";
import { LEVELS, levelUrl, lockedBy, nextLevel, openCutscenes } from "./levels";

describe("the levels of the menu", () => {
  test("each opens its own map in first person", () => {
    for (const level of LEVELS) {
      const { search } = new URL(levelUrl(level), "http://localhost");
      expect(resolveSettings(search, false, null).map).toBe(level.map);
      expect(new URLSearchParams(search).get("mode")).toBe("fps");
    }
    expect(new Set(LEVELS.map((l) => l.map)).size).toBe(LEVELS.length);
  });
  test("the first is open, each other one opens with the badge of the one before", () => {
    expect(lockedBy(LEVELS[0].map, [], false)).toBeNull();
    LEVELS.slice(1).forEach((level, i) => {
      expect(lockedBy(level.map, [], false)).toBe(LEVELS[i]);
      expect(lockedBy(level.map, [], true)).toBeNull();
      expect(lockedBy(level.map, [level.map], false)).toBe(LEVELS[i]);
      expect(lockedBy(level.map, [LEVELS[i].map], false)).toBeNull();
      expect(nextLevel(LEVELS[i].map)).toBe(level);
    });
    expect(nextLevel(LEVELS.at(-1)!.map)).toBeUndefined();
  });
  test("only the videos of open levels are downloaded ahead", () => {
    expect(openCutscenes([], false)).toEqual([LEVELS[0].cutscene!]);
    expect(openCutscenes(LEVELS.map((l) => l.map), false)).toEqual(LEVELS.flatMap((l) => l.cutscene ?? []));
  });
  test("each cutscene has a version in its name: browsers never ask for it again", () => {
    for (const { cutscene } of LEVELS) if (cutscene) expect(cutscene).toMatch(/^\/cutscenes\/\w+\.v\d+\.mp4$/);
  });
  test("each has its picture, and its cutscene if it names one", () => {
    for (const { picture, cutscene } of LEVELS) {
      for (const file of [picture, cutscene ?? []].flat()) expect(existsSync(`${import.meta.dir}/../../../public${file}`)).toBe(true);
    }
  });
});
