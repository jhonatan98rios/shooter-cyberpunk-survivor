import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import credits from "../../../public/music/metadata.json";
import { MAPS } from ".";

describe("the music of the maps", () => {
  test("each map plays the track its credits name, and the file is there", () => {
    expect(credits.tracks.map((t) => t.map).sort()).toEqual(Object.keys(MAPS).sort());
    for (const { map, file } of credits.tracks) {
      expect(MAPS[map as keyof typeof MAPS].music).toBe(`/music/${file}`);
      expect(existsSync(`${import.meta.dir}/../../../public/music/${file}`)).toBe(true);
    }
  });
});
