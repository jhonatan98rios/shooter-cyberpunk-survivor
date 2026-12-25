import { ITEM_IDS, ITEMS, UPGRADES, type ItemId, type UpgradeId } from "../config/economy";
import { RAM } from "../config/hacks";

// What the player keeps between runs: his money, what he bought and the level of each upgrade. Kept in localStorage, with the same store shape
// as settings.ts, for useSyncExternalStore.

export type Levels = Record<UpgradeId, number>; // 0: none bought
export type Profile = { money: number; owned: readonly ItemId[]; levels: Levels };

const KEY = "cyberpsycho-profile";
export const EMPTY_PROFILE: Profile = { money: 0, owned: [], levels: { ram: 0, speed: 0 } };

// `saved` is the stored JSON. Whatever is damaged or unknown in it is left out.
export function resolveProfile(saved: string | null): Profile {
  let p: Partial<Record<keyof Profile, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(saved ?? "{}");
    if (parsed && typeof parsed === "object") p = parsed;
  } catch {
    // damaged entry: start again
  }
  const { money, owned } = p;
  const saw = (p.levels && typeof p.levels === "object" ? p.levels : {}) as Partial<Record<UpgradeId, unknown>>; // not in the first profiles
  const level = (id: UpgradeId) => {
    const n = saw[id];
    return typeof n === "number" && n > 0 ? Math.min(Math.floor(n), UPGRADES[id].levels.length) : 0;
  };
  return {
    money: typeof money === "number" && Number.isFinite(money) && money > 0 ? Math.floor(money) : 0,
    owned: Array.isArray(owned) ? ITEM_IDS.filter((id) => owned.includes(id)) : [],
    levels: { ram: level("ram"), speed: level("speed") },
  };
}

export const withMoney = (p: Profile, amount: number): Profile => ({ ...p, money: p.money + amount });

// Null when he has it already or cannot pay for it.
export function withItem(p: Profile, id: ItemId): Profile | null {
  const { price } = ITEMS[id];
  if (p.owned.includes(id) || p.money < price) return null;
  return { ...p, money: p.money - price, owned: [...p.owned, id] };
}

// The next level; null at the last one, without a hack, or when he cannot pay for it.
export function withLevel(p: Profile, id: UpgradeId): Profile | null {
  const next = UPGRADES[id].levels[p.levels[id]];
  if (!next || !p.owned.length || p.money < next.price) return null;
  return { ...p, money: p.money - next.price, levels: { ...p.levels, [id]: p.levels[id] + 1 } };
}

// RAM, or RAM per second, at a level.
export const valueAt = (id: UpgradeId, level: number): number => (level > 0 ? UPGRADES[id].levels[level - 1].value : id === "ram" ? RAM.start : RAM.speed);

let state: Profile | null = null;
let kept = true; // the last change was saved. If not (private mode), it lasts until the page is closed
const subs = new Set<() => void>();

function read(): Profile {
  try {
    return resolveProfile(window.localStorage.getItem(KEY));
  } catch {
    kept = false;
    return state ?? EMPTY_PROFILE;
  }
}

function save(next: Profile) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    kept = true;
  } catch {
    kept = false;
  }
  subs.forEach((f) => f());
}

// Before a change: another tab may have earned or spent since.
const latest = () => (kept ? read() : (state ?? EMPTY_PROFILE));

const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return; // null: everything was cleared
  state = read();
  subs.forEach((f) => f());
};

export const profile = {
  get: (): Profile => (state ??= read()),
  earn(amount: number) {
    if (amount > 0) save(withMoney(latest(), amount));
  },
  // False when he has it already or cannot pay for it.
  buy(id: ItemId): boolean {
    const next = withItem(latest(), id);
    if (next) save(next);
    return !!next;
  },
  // False at the last level, without a hack, or when he cannot pay for it.
  upgrade(id: UpgradeId): boolean {
    const next = withLevel(latest(), id);
    if (next) save(next);
    return !!next;
  },
  subscribe(fn: () => void) {
    if (subs.size === 0) window.addEventListener("storage", onStorage);
    subs.add(fn);
    return () => {
      subs.delete(fn);
      if (subs.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
};
