import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEMS } from "../config/economy";
import { EMPTY_PROFILE, profile, resolveProfile, withItem, withMoney } from "./profile";

const PRICE = ITEMS.carHack.price;

describe("resolveProfile", () => {
  test("a new player has nothing", () => {
    expect(resolveProfile(null)).toEqual(EMPTY_PROFILE);
  });

  test("reads back what was saved", () => {
    const p = { money: 120, owned: ["carHack" as const] };
    expect(resolveProfile(JSON.stringify(p))).toEqual(p);
  });

  test("damaged or unknown values are left out", () => {
    for (const saved of ["{oops", "null", "[]", "7"]) expect(resolveProfile(saved)).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: -5, owned: "carHack" }))).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: "900", owned: ["jetpack", "carHack", "carHack"] }))).toEqual({ money: 0, owned: ["carHack"] });
  });
});

describe("buying", () => {
  test("takes the price and gives the item", () => {
    expect(withItem(withMoney(EMPTY_PROFILE, PRICE + 30), "carHack")).toEqual({ money: 30, owned: ["carHack"] });
  });

  test("not without the money, and not twice", () => {
    expect(withItem({ money: PRICE - 1, owned: [] }, "carHack")).toBeNull();
    expect(withItem({ money: PRICE * 5, owned: ["carHack"] }, "carHack")).toBeNull();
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
    expect(resolveProfile(stored)).toEqual({ money: 100, owned: ["carHack"] });

    blocked = true;
    profile.earn(50);
    profile.earn(50);
    expect(profile.get()).toEqual({ money: 200, owned: ["carHack"] });
  });
});
