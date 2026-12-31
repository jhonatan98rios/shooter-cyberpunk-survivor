// Money: what a run pays and what the shop sells. A first guess, to tune by playing (docs/cyberpunk-features.md).

export const PAY = {
  perXp: 1, // $ for each XP a kill gives, so a new enemy needs no price of its own. Later maps pay it several times (Foes.pay)
  horde: 10, // $ for each horde survived
} as const;

// For testing: with true the shop sells everything and takes nothing off his balance, in every build.
export const INFINITE_MONEY: boolean = false;

// Passive implants only change numbers; active ones change how he plays.
export const SHOP_TABS = { hacks: "Hacks", passive: "Passive implants", active: "Active implants" } as const;
export type ShopTab = keyof typeof SHOP_TABS;
export const SHOP_TAB_IDS = Object.keys(SHOP_TABS) as ShopTab[];

// needs: the item he must own first
export type ShopItem = { name: string; description: string; price: number; needs?: string };

// The hacks and their versions (config/hacks.ts), and what changes his body. Bought once, owned for good.
export const ITEMS = {
  carHack: {
    name: "Car hack",
    description: "Look at a car and hack it (E): once loaded, it drives in circles for 3 s and runs over whoever is near.",
    price: 500,
  },
  carLonger: { name: "Car: Longer", description: "The car circles for 4 s.", price: 600, needs: "carHack" },
  carExplosive: { name: "Car: Explosive", description: "The car circles for 3 s, then explodes. Keep away.", price: 1200, needs: "carHack" },
  droneHack: {
    name: "Drone hack",
    description: "Look at a combat drone and hack it (E): once loaded, it loses control, falls and explodes. Drones come from three stars on.",
    price: 800,
  },
  droneKamikaze: { name: "Drone: Kamikaze", description: "The drone throws itself at the nearest enemy and explodes.", price: 1000, needs: "droneHack" },
  droneAlly: { name: "Drone: Ally", description: "The drone shoots at your enemies for 3 s, then throws itself at the nearest one.", price: 2000, needs: "droneHack" },
  superJump: { name: "Super jump", description: "Jump 4 m high (Space), over cars and people, or onto a car.", price: 600 },
  hook: {
    name: "Grapple hook",
    description: "Press jump again in the air to hook what you aim at, up to 25 m away: kick an enemy down, land on a car, or break a drone. Ready again after 4 s.",
    price: 900,
    needs: "superJump",
  },
  dash: { name: "Dash", description: "Press run twice (Shift, or the Run button) to dash 6 m ahead. Nothing hurts you on the way. Ready again after 3 s.", price: 700 },
} as const satisfies Record<string, ShopItem>;

// In this world animals are almost legends: some implants carry their names.
// Passive implants, bought level by level, each kept for good.
// needsHack: on sale once he owns a hack, as without one it does nothing.
// value: how many times the damage; how many times the health; RAM; RAM loaded per second by each hack; share of the damage removed; how many times as fast he reloads; what the
// eyes can do (EYES).
// Level 0 is in valueAt (game/profile.ts).
export type Upgrade = { name: string; description: string; needsHack?: boolean; levels: readonly { value: number; price: number }[] };

export const UPGRADES = {
  // These two are what opens the later maps (docs/bestiary.md, the ladder). A run in downtown that ends at three stars pays the first level of one.
  bite: {
    name: "Jaguar Bite",
    description: "Every weapon hits harder. Multiplies the damage your levels give.",
    levels: [{ value: 1.25, price: 300 }, { value: 1.5, price: 600 }, { value: 1.8, price: 1000 }, { value: 2.1, price: 1600 }, { value: 2.5, price: 2400 }],
  },
  heart: {
    name: "Whale Heart",
    description: "More health. Multiplies what your levels and cards give.",
    levels: [{ value: 1.25, price: 300 }, { value: 1.5, price: 600 }, { value: 1.8, price: 1000 }, { value: 2.1, price: 1600 }, { value: 2.5, price: 2400 }],
  },
  ram: {
    name: "More RAM",
    needsHack: true,
    description: "More hacks at the same time. Each takes as long as before.",
    levels: [{ value: 4, price: 400 }, { value: 5, price: 800 }, { value: 6, price: 1600 }],
  },
  speed: {
    name: "Faster RAM",
    needsHack: true,
    description: "Every hack loads faster. It takes the same RAM.",
    levels: [{ value: 1.25, price: 400 }, { value: 1.5, price: 800 }, { value: 2, price: 1600 }],
  },
  armor: {
    name: "Pangolin Skin",
    description: "Every hit hurts less. Adds to the resistance your levels give.",
    levels: [{ value: 0.07, price: 400 }, { value: 0.14, price: 800 }, { value: 0.2, price: 1600 }],
  },
  hands: {
    name: "Smart hands",
    description: "Every weapon reloads faster. Adds to the speed your levels give.",
    levels: [{ value: 1.1, price: 400 }, { value: 1.2, price: 800 }, { value: 1.3, price: 1600 }],
  },
  eyes: {
    name: "Falcon eyed",
    description: "Enemies stand out while you aim. Later, aim twice in a row to turn straight to the one closest to the crosshair. Ready again after 6 s.",
    levels: [{ value: 1, price: 400 }, { value: 2, price: 800 }, { value: 3, price: 1600 }],
  },
} as const satisfies Record<string, Upgrade>;

// From which value of `eyes` on he has each: enemies stand out; the turn to the body; to the weak spot.
export const EYES = { highlight: 1, body: 2, weak: 3 } as const;

export type UpgradeId = keyof typeof UPGRADES;
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[]; // in the order of the shop: what needs another item comes right after it
