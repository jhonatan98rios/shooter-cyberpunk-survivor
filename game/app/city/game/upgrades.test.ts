import { describe, expect, test } from "bun:test";
import { UPGRADES } from "../config/progression";
import { offer } from "./upgrades";

describe("offer", () => {
  test("a weapon he does not have, and health", () => {
    expect(offer(["pistol"])).toEqual([{ kind: "weapon", id: UPGRADES.weapon }, { kind: "health" }]);
  });
  test("only health once he has the weapon, or no free slot", () => {
    expect(offer(["pistol", UPGRADES.weapon])).toEqual([{ kind: "health" }]);
    expect(offer(["pistol", "smg", "rifle", "sniper"])).toEqual([{ kind: "health" }]);
  });
});
