import { describe, expect, test } from "bun:test";
import { START_WEAPON, WEAPON_LIMIT } from "../config/weapons";
import { neighbour, put, type Loadout } from "./loadout";

const FULL: Loadout = ["pistol", "dual", "smg", "rifle"];

describe("loadout", () => {
  test("a new weapon goes to the first free slot", () => {
    expect(put([START_WEAPON], "dual")).toEqual([START_WEAPON, "dual"]);
  });
  test("a weapon he has is not given twice", () => {
    expect(put(["pistol", "dual"], "dual")).toBeNull();
    expect(put(["pistol", "dual"], "dual", 0)).toBeNull();
  });
  test("full slots take nothing, unless one is named to be replaced", () => {
    expect(FULL.length).toBe(WEAPON_LIMIT);
    expect(put(FULL, "sniper")).toBeNull();
    expect(put(FULL, "sniper", 2)).toEqual(["pistol", "dual", "sniper", "rifle"]);
    expect(FULL[2]).toBe("smg");
  });
  test("a slot past the free one leaves no hole", () => {
    expect(put(["pistol"], "smg", 3)).toEqual(["pistol", "smg"]);
    expect(put(["pistol"], "smg", WEAPON_LIMIT)).toBeNull();
  });
  test("the wheel goes round the weapons he has", () => {
    expect(neighbour(["pistol", "dual"], "dual", 1)).toBe("pistol");
    expect(neighbour(["pistol", "dual"], "pistol", -1)).toBe("dual");
    expect(neighbour(["pistol"], "pistol", 1)).toBe("pistol");
  });
});
