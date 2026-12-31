import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_IDS, ITEMS, SHOP_TAB_IDS, UPGRADE_IDS, UPGRADES, type ShopItem } from "../config/economy";
import { changed, EMPTY_PROFILE, inShop, onTab, profile, resolveProfile, seen, valueAt, withBadge, withItem, withLevel, withMoney, withPick } from "./profile";

const LV = (l: Partial<typeof EMPTY_PROFILE.levels>) => ({ ...EMPTY_PROFILE.levels, ...l });
const PRICE = ITEMS.carHack.price;
// with the basic version of what he owns picked, unless it says otherwise
const has = (p: Partial<typeof EMPTY_PROFILE>): typeof EMPTY_PROFILE => ({ ...EMPTY_PROFILE, picked: { car: p.owned?.includes("carHack") ? "carHack" : null, drone: null }, ...p });

describe("resolveProfile", () => {
  test("a new player has nothing", () => {
    expect(resolveProfile(null)).toEqual(EMPTY_PROFILE);
  });

  test("reads back what was saved", () => {
    const p = has({ money: 120, owned: ["carHack"], levels: LV({ ram: 2, speed: 1 }) });
    expect(resolveProfile(JSON.stringify(p))).toEqual(p);
  });

  test("damaged or unknown values are left out", () => {
    for (const saved of ["{oops", "null", "[]", "7"]) expect(resolveProfile(saved)).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: -5, owned: "carHack" }))).toEqual(EMPTY_PROFILE);
    expect(resolveProfile(JSON.stringify({ money: "900", owned: ["jetpack", "carHack", "carHack"] }))).toEqual(has({ owned: ["carHack"] }));
    expect(resolveProfile(JSON.stringify({ levels: { ram: 99, speed: "2" } })).levels).toEqual(LV({ ram: UPGRADES.ram.levels.length }));
  });

  test("one saved before there were levels still loads", () => {
    expect(resolveProfile('{"money":70,"owned":["carHack"]}')).toEqual(has({ money: 70, owned: ["carHack"] }));
  });
});

describe("badges", () => {
  test("one for each map won, once, and saved with the rest", () => {
    const p = withBadge(has({ money: 5 }), "downtown")!;
    expect(p).toEqual(has({ money: 5, badges: ["downtown"] }));
    expect(withBadge(p, "downtown")).toBeNull();
    expect(resolveProfile(JSON.stringify(p))).toEqual(p);
  });
  test("damaged or unknown ones are left out", () => {
    expect(resolveProfile('{"badges":["moon","suburb",3,"suburb"]}').badges).toEqual(["suburb"]);
    expect(resolveProfile('{"badges":"suburb"}').badges).toEqual([]);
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

  test("the super jump is no hack: it is not picked and RAM is not sold for it", () => {
    const p = withItem(has({ money: 1e6 }), "superJump")!;
    expect(p.owned).toEqual(["superJump"]);
    expect(p.picked).toEqual({ car: null, drone: null });
    expect(withPick(p, "superJump")).toBeNull();
    expect(withLevel(p, "ram")).toBeNull();
    expect(resolveProfile(JSON.stringify(p))).toEqual(p);
  });

  test("RAM needs a hack, armor and hands do not", () => {
    const can = UPGRADE_IDS.filter((id) => withLevel(has({ money: 1e6 }), id));
    expect(can).toEqual(["bite", "heart", "armor", "hands", "eyes"]);
  });

  test("one saved before there were armor and hands keeps its RAM", () => {
    expect(resolveProfile('{"owned":["carHack"],"levels":{"ram":2,"speed":1}}').levels).toEqual(LV({ ram: 2, speed: 1 }));
  });

  test("levels are bought in order up to the last one", () => {
    for (const id of UPGRADE_IDS) {
      const { levels } = UPGRADES[id];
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

describe("the tabs of the shop", () => {
  test("hacks, RAM and the jump each have their own", () => {
    expect(onTab(["carHack"], "hacks")).toEqual({ items: ["carHack", "carLonger", "carExplosive", "droneHack"], upgrades: [] });
    expect(onTab(["carHack"], "passive")).toEqual({ items: [], upgrades: ["bite", "heart", "ram", "speed", "armor", "hands", "eyes"] });
    expect(onTab(["carHack"], "active")).toEqual({ items: ["superJump", "dash"], upgrades: [] });
  });
  test("the hook shows up with the super jump", () => {
    expect(onTab(["superJump"], "active").items).toEqual(["superJump", "hook", "dash"]);
    expect(onTab(["dash"], "active").items).toEqual(["superJump", "dash"]);
    expect(withItem(has({ money: 1e6, owned: ["dash"] }), "hook")).toBeNull();
  });
  test("what needs another item is listed under it", () => {
    ITEM_IDS.forEach((id, i) => {
      const needs = (ITEMS[id] as ShopItem).needs;
      const above = ITEM_IDS.slice(0, i).filter((o) => !(ITEMS[o] as ShopItem).needs).at(-1);
      if (needs) expect(above as string).toBe(needs);
    });
  });
  test("RAM is not shown without a hack", () => {
    expect(onTab(["superJump"], "passive").upgrades).toEqual(["bite", "heart", "armor", "hands", "eyes"]);
  });
  test("everything on sale is on one tab", () => {
    const owned = ["carHack", "droneHack"] as const;
    expect(SHOP_TAB_IDS.flatMap((t) => onTab(owned, t).items).sort()).toEqual(inShop(owned).sort());
  });
});

describe("the version of a hack", () => {
  const RICH = has({ money: 1e6, owned: ["carHack", "droneHack"], picked: { car: "carHack", drone: "droneHack" } });
  test("is not in the shop until he owns the basic one", () => {
    expect(inShop([])).toEqual(["carHack", "droneHack", "superJump", "dash"]);
    expect(inShop(["carHack"])).toEqual(["carHack", "carLonger", "carExplosive", "droneHack", "superJump", "dash"]);
    expect(inShop(["droneHack"])).toEqual(["carHack", "droneHack", "droneKamikaze", "droneAlly", "superJump", "dash"]);
  });
  test("cannot be bought without the basic one", () => {
    expect(withItem(has({ money: 1e6 }), "carExplosive")).toBeNull();
    expect(withItem(has({ money: 1e6, owned: ["carHack"] }), "droneAlly")).toBeNull();
  });
  test("is picked when bought only if the RAM is enough, and later by hand", () => {
    const poor = withItem(RICH, "carExplosive")!;
    expect(poor.owned).toContain("carExplosive");
    expect(poor.picked.car).toBe("carHack");
    expect(withPick(poor, "carExplosive")).toBeNull();
    expect(withPick({ ...poor, levels: LV({ ram: 1, speed: 3 }) }, "carExplosive")).toBeNull();
    const able = { ...poor, levels: LV({ ram: 2 }) };
    expect(withPick(able, "carExplosive")!.picked).toEqual({ car: "carExplosive", drone: "droneHack" });
    expect(withItem(RICH, "droneKamikaze")!.picked).toEqual({ car: "carHack", drone: "droneKamikaze" }); // 3 RAM: fits
    expect(withPick(RICH, "carLonger")).toBeNull(); // not bought
  });
  test("is read back, and falls back to the basic one", () => {
    const saved = { ...RICH, owned: ["carHack", "carExplosive", "droneHack"], picked: { car: "carExplosive", drone: "droneAlly" } };
    expect(resolveProfile(JSON.stringify({ ...saved, levels: LV({ ram: 2 }) })).picked).toEqual({ car: "carExplosive", drone: "droneHack" });
    expect(resolveProfile(JSON.stringify(saved)).picked.car).toBe("carHack"); // too little RAM
    expect(resolveProfile('{"money":1,"owned":["carHack"]}').picked).toEqual({ car: "carHack", drone: null });
    expect(resolveProfile('{"owned":["carExplosive"]}').owned).toEqual([]);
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

describe("infinite money, for testing", () => {
  const poor = has({ money: 7 });
  test("he can buy anything, and his own balance stays", () => {
    expect(seen(poor, true).money).toBe(Infinity);
    expect(changed(poor, (p) => withItem(p, "superJump"), true)).toEqual({ ...poor, owned: ["superJump"] });
    expect(changed(poor, (p) => withLevel(p, "armor"), true)).toEqual({ ...poor, levels: LV({ armor: 1 }) });
  });
  test("off, nothing changes", () => {
    expect(seen(poor, false)).toBe(poor);
    expect(changed(poor, (p) => withItem(p, "superJump"), false)).toBeNull();
    expect(changed(has({ money: 700 }), (p) => withItem(p, "superJump"), false)!.money).toBe(100);
  });
});
