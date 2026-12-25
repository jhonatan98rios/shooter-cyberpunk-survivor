import { ITEM_IDS, ITEMS, type ItemId } from "../config/economy";

// What the player keeps between runs: his money and what he bought. Kept in localStorage, with the same store shape
// as settings.ts, for useSyncExternalStore.

export type Profile = { money: number; owned: readonly ItemId[] };

const KEY = "cyberpsycho-profile";
export const EMPTY_PROFILE: Profile = { money: 0, owned: [] };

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
  return {
    money: typeof money === "number" && Number.isFinite(money) && money > 0 ? Math.floor(money) : 0,
    owned: Array.isArray(owned) ? ITEM_IDS.filter((id) => owned.includes(id)) : [],
  };
}

export const withMoney = (p: Profile, amount: number): Profile => ({ ...p, money: p.money + amount });

// Null when he has it already or cannot pay for it.
export function withItem(p: Profile, id: ItemId): Profile | null {
  const { price } = ITEMS[id];
  if (p.owned.includes(id) || p.money < price) return null;
  return { money: p.money - price, owned: [...p.owned, id] };
}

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
  subscribe(fn: () => void) {
    if (subs.size === 0) window.addEventListener("storage", onStorage);
    subs.add(fn);
    return () => {
      subs.delete(fn);
      if (subs.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
};
