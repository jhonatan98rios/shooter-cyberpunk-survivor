import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEMS, UPGRADES } from "../config/economy";
import { EMPTY_PROFILE, profile, resolveProfile, valueAt, withItem, withLevel, withMoney } from "./profile";

const PRICE = ITEMS.carHack.price;
const has = (p: Partial<typeof EMPTY_PROFILE>) => ({ ...EMPTY_PROFILE, ...p });

describe("resolveProfile", () => {
  test("a new player has nothing", () => {
    expect(resolveProfile(null)).toEqual(EMPTY_PROFILE);
  });

  test("reads back what was saved", () => {
    const p = has({ money: 120, owned: ["carHack"], levels: { ram: 2, speed: 1 } });
    expect(resolveProfile(JSON.stringify(p))).toEqual(p);
  });

  test("damaged or unknown values are left out", () => {
    for (const saved of ["{oops", "null", "[]", "7"]) expect(resolveProfile(saved)).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: -5, owned: "carHack" }))).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: "900", owned: ["jetpack", "carHack", "carHack"] }))).toEqual(has({ owned: ["carHack"] }));
    expect(resolveProfile(JSON.stringify({ levels: { ram: 99, speed: "2" } })).levels).toEqual({ ram: UPGRADES.ram.levels.length, speed: 0 });
  });

  test("one saved before there were levels still loads", () => {
    expect(resolveProfile('{"money":70,"owned":["carHack"]}')).toEqual(has({ money: 70, owned: ["carHack"] }));
  });
});

describe("buying", () => {
  test("takes the price and gives the item", () => {
    expect(withItem(withMoney(EMPTY_PROFILE, PRICE + 30), "carHack")).toEqual(has({ money: 30, owned: ["carHack"] }));
  });

  test("not without the money, and not twice", () => {
    expect(withItem(has({ money: PRICE - 1 }), "carHack")).toBeNull();
    expect(withItem(has({ money: PRICE * 5, owned: ["carHack"] }), "carHack")).toBeNull();
  });

  test("levels are bought in order up to the last one, and only with a hack", () => {
    for (const id of ["ram", "speed"] as const) {
      const { levels } = UPGRADES[id];
      expect(withLevel(has({ money: 1e6 }), id)).toBeNull();
      expect(withLevel(has({ money: levels[0].price - 1, owned: ["carHack"] }), id)).toBeNull();
      let p = has({ money: 1e6, owned: ["carHack"] });
      let paid = 0;
      let last = valueAt(id, 0);
      for (const l of levels) {
        p = withLevel(p, id)!;
        paid += l.price;
        expect(p.money).toBe(1e6 - paid);
        expect(valueAt(id, p.levels[id])).toBe(l.value);
        expect(l.value).toBeGreaterThan(last);
        last = l.value;
      }
      expect(withLevel(p, id)).toBeNull();
    }
  });
});

describe("the saved profile", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "window");
  let stored: string | null = null;
  let blocked = false;
  const localStorage = {
    getItem: () => {
      if (blocked) throw new Error("blocked");
      return stored;
    },
    setItem: (_: string, v: string) => {
      if (blocked) throw new Error("blocked");
      stored = v;
    },
  };
  beforeEach(() => {
    Object.defineProperty(globalThis, "window", { value: { localStorage }, configurable: true });
  });
  afterEach(() => {
    if (before) Object.defineProperty(globalThis, "window", before);
    else Reflect.deleteProperty(globalThis, "window");
  });

  test("is kept, counts what another tab earned, and survives a blocked storage", () => {
    profile.earn(PRICE);
    expect(resolveProfile(stored).money).toBe(PRICE);

    stored = JSON.stringify({ money: PRICE + 100, owned: [] }); // another tab
    expect(profile.buy("carHack")).toBe(true);
    expect(profile.buy("carHack")).toBe(false);
    expect(resolveProfile(stored)).toEqual(has({ money: 100, owned: ["carHack"] }));

    blocked = true;
    profile.earn(50);
    profile.earn(50);
    expect(profile.get()).toEqual(has({ money: 200, owned: ["carHack"] }));
  });
});
