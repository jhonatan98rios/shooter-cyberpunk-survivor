import { INFINITE_MONEY, ITEM_IDS, ITEMS, UPGRADE_IDS, UPGRADES, type ItemId, type ShopItem, type ShopTab, type Upgrade, type UpgradeId } from "../config/economy";
import { CAR_HACKS, DRONE_HACKS, RAM, RAM_OF, type CarHackId, type DroneHackId, type HackId } from "../config/hacks";
import { isMapName, type MapName } from "../maps/names";

// What the player keeps between runs: his money, what he bought, the level of each upgrade, the hacks he takes along and the maps he has won. Kept in localStorage, with the same store shape
// as settings.ts, for useSyncExternalStore.

export type Levels = Record<UpgradeId, number>; // 0: none bought
export type Picked = { car: CarHackId | null; drone: DroneHackId | null }; // the version of each hack for the next run; null: he has none
export type Profile = { money: number; owned: readonly ItemId[]; levels: Levels; picked: Picked; badges: readonly MapName[] }; // badges: the maps he has won

const KEY = "cyberpsycho-profile";
const levelsFrom = (level: (id: UpgradeId) => number) => Object.fromEntries(UPGRADE_IDS.map((id) => [id, level(id)])) as Levels;
export const EMPTY_PROFILE: Profile = { money: 0, owned: [], levels: levelsFrom(() => 0), picked: { car: null, drone: null }, badges: [] };

const needsOf = (id: ItemId): string | undefined => (ITEMS[id] as ShopItem).needs;
export const isHack = (id: ItemId): id is HackId => id in RAM_OF; // else it works by itself and takes no RAM
const isCar = (id: ItemId): id is CarHackId => id in CAR_HACKS;
const isDrone = (id: ItemId): id is DroneHackId => id in DRONE_HACKS;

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
  const has = Array.isArray(owned) ? ITEM_IDS.filter((id) => owned.includes(id) && (!needsOf(id) || owned.includes(needsOf(id)))) : [];
  const levels = levelsFrom(level);
  // The version he picked, or the basic one: not in the first profiles.
  const saidPicked: unknown[] = p.picked && typeof p.picked === "object" ? Object.values(p.picked) : [];
  const pick = <T extends HackId>(kind: (id: ItemId) => id is T): T | null => {
    const mine = has.filter(kind);
    return mine.find((id) => saidPicked.includes(id) && RAM_OF[id] <= valueAt("ram", levels.ram)) ?? mine[0] ?? null;
  };
  return {
    money: typeof money === "number" && Number.isFinite(money) && money > 0 ? Math.floor(money) : 0,
    owned: has,
    levels,
    picked: { car: pick(isCar), drone: pick(isDrone) },
    badges: Array.isArray(p.badges) ? [...new Set(p.badges.filter(isMapName))] : [], // not in the first profiles
  };
}

export const withMoney = (p: Profile, amount: number): Profile => ({ ...p, money: p.money + amount });

// Null when he has it already.
export const withBadge = (p: Profile, map: MapName): Profile | null => (p.badges.includes(map) ? null : { ...p, badges: [...p.badges, map] });

// What the shop shows: a version stays hidden until he owns the hack it belongs to.
export const inShop = (owned: readonly ItemId[]): ItemId[] => ITEM_IDS.filter((id) => !needsOf(id) || owned.some((o) => o === needsOf(id)));

const onSale = (id: UpgradeId, owned: readonly ItemId[]) => !(UPGRADES[id] as Upgrade).needsHack || owned.some(isHack);

// The same, one tab at a time. What is not a hack is an active implant; the RAM stays hidden until he owns a hack.
export const onTab = (owned: readonly ItemId[], tab: ShopTab): { items: ItemId[]; upgrades: UpgradeId[] } => ({
  items: tab === "passive" ? [] : inShop(owned).filter((id) => isHack(id) === (tab === "hacks")),
  upgrades: tab === "passive" ? UPGRADE_IDS.filter((id) => onSale(id, owned)) : [],
});

// Null when he has it already, cannot pay for it or lacks the one it needs. He takes it along if his RAM is enough.
export function withItem(p: Profile, id: ItemId): Profile | null {
  const { price } = ITEMS[id];
  if (p.owned.includes(id) || p.money < price || !inShop(p.owned).includes(id)) return null;
  const next = { ...p, money: p.money - price, owned: [...p.owned, id] };
  return withPick(next, id) ?? next;
}

// He takes this version into the next run; null when he does not own it or has too little RAM for it.
export function withPick(p: Profile, id: ItemId): Profile | null {
  if (!p.owned.includes(id) || !isHack(id) || RAM_OF[id] > valueAt("ram", p.levels.ram)) return null;
  return { ...p, picked: isCar(id) ? { ...p.picked, car: id } : isDrone(id) ? { ...p.picked, drone: id } : p.picked };
}

// The next level; null at the last one, when it needs a hack and he has none, or when he cannot pay for it.
export function withLevel(p: Profile, id: UpgradeId): Profile | null {
  const next = UPGRADES[id].levels[p.levels[id]];
  if (!next || !onSale(id, p.owned) || p.money < next.price) return null;
  return { ...p, money: p.money - next.price, levels: { ...p.levels, [id]: p.levels[id] + 1 } };
}

const BASE: Record<UpgradeId, number> = { bite: 1, heart: 1, ram: RAM.start, speed: RAM.speed, armor: 0, hands: 1, eyes: 0 }; // before the first level

// What an upgrade gives at a level (config/economy.ts tells in what unit).
export const valueAt = (id: UpgradeId, level: number): number => (level > 0 ? UPGRADES[id].levels[level - 1].value : BASE[id]);

// What the game sees of a saved profile, and what is saved after a change of what it saw: with infinite money his own balance stays as it was.
export const seen = (saved: Profile, infinite: boolean): Profile => (infinite ? { ...saved, money: Infinity } : saved);
export const changed = (saved: Profile, change: (p: Profile) => Profile | null, infinite: boolean): Profile | null => {
  const next = change(seen(saved, infinite));
  return next && infinite ? { ...next, money: saved.money } : next;
};

let real: Profile | null = null; // as it is saved
let state: Profile | null = null; // as the game sees it
let kept = true; // the last change was saved. If not (private mode), it lasts until the page is closed
const subs = new Set<() => void>();

function read(): Profile {
  try {
    return resolveProfile(window.localStorage.getItem(KEY));
  } catch {
    kept = false;
    return real ?? EMPTY_PROFILE;
  }
}

function set(next: Profile): Profile {
  real = next;
  return (state = seen(next, INFINITE_MONEY));
}

function save(next: Profile) {
  set(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
    kept = true;
  } catch {
    kept = false;
  }
  subs.forEach((f) => f());
}

// Before a change: another tab may have earned or spent since.
const latest = () => (kept ? read() : (real ?? EMPTY_PROFILE));

// False when `f` has nothing to change.
function change(f: (p: Profile) => Profile | null): boolean {
  const next = changed(latest(), f, INFINITE_MONEY);
  if (next) save(next);
  return !!next;
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return; // null: everything was cleared
  set(read());
  subs.forEach((f) => f());
};

export const profile = {
  get: (): Profile => state ?? set(read()),
  earn(amount: number) {
    if (amount > 0) save(withMoney(latest(), amount));
  },
  // He won this map. False when he had before.
  win: (map: MapName): boolean => change((p) => withBadge(p, map)),
  // False when he has it already or cannot pay for it.
  buy: (id: ItemId): boolean => change((p) => withItem(p, id)),
  // False at the last level, when it needs a hack and he has none, or when he cannot pay for it.
  upgrade: (id: UpgradeId): boolean => change((p) => withLevel(p, id)),
  pick: (id: ItemId): boolean => change((p) => withPick(p, id)),
  subscribe(fn: () => void) {
    if (subs.size === 0) window.addEventListener("storage", onStorage);
    subs.add(fn);
    return () => {
      subs.delete(fn);
      if (subs.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
};
