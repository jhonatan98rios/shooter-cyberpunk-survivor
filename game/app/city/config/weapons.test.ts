import { describe, expect, test } from "bun:test";
import { WEAPONS, type WeaponId } from "./weapons";

describe("weapons", () => {
  // from the fastest to the slowest
  const families: WeaponId[][] = [["dual", "pistol", "revolver"], ["smg", "lmg", "rifle"]];
  test("the more damage a bullet does, the slower the gun", () => {
    for (const family of families) {
      for (let i = 1; i < family.length; i++) {
        const [a, b] = [WEAPONS[family[i - 1]], WEAPONS[family[i]]];
        expect(b.damage).toBeGreaterThan(a.damage);
        expect(b.cooldown).toBeGreaterThan(a.cooldown);
      }
    }
  });
  test("the rifle beats the machine gun in damage per second, firing and with the reloads", () => {
    const { rifle, lmg } = WEAPONS;
    const firing = (w: typeof rifle) => w.damage / w.cooldown;
    const sustained = (w: typeof rifle) => (w.damage * w.magSize) / (w.cooldown * w.magSize + w.reloadTime);
    expect(firing(rifle)).toBeGreaterThan(firing(lmg));
    expect(sustained(rifle)).toBeGreaterThan(sustained(lmg));
  });
});
