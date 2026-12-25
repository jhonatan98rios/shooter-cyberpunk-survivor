// Money: what a run pays and what the shop sells. A first guess, to tune by playing (docs/cyberpunk-features.md).

export const PAY = {
  perXp: 5, // $ for each XP a kill gives, so a new enemy needs no price of its own
  horde: 50, // $ for each horde survived
} as const;

export type ShopItem = { name: string; description: string; price: number };

// Bought once, owned for good.
export const ITEMS = {
  carHack: {
    name: "Car hack",
    description: "Look at a car and hack it (E): once loaded, it drives in circles for 3 s and runs over whoever is near.",
    price: 500,
  },
  droneHack: {
    name: "Drone hack",
    description: "Look at a combat drone and hack it (E): once loaded, it loses control, falls and explodes. Drones come from three stars on.",
    price: 800,
  },
} as const satisfies Record<string, ShopItem>;

// Bought level by level, each kept for good. On sale once he owns a hack: without one they do nothing.
// value: RAM, or RAM loaded per second by each hack. Level 0 is RAM in config/hacks.ts.
export type Upgrade = { name: string; description: string; levels: readonly { value: number; price: number }[] };

export const UPGRADES = {
  ram: {
    name: "More RAM",
    description: "More hacks at the same time. Each takes as long as before.",
    levels: [{ value: 4, price: 400 }, { value: 5, price: 800 }, { value: 6, price: 1600 }],
  },
  speed: {
    name: "Faster RAM",
    description: "Every hack loads faster. It takes the same RAM.",
    levels: [{ value: 1.25, price: 400 }, { value: 1.5, price: 800 }, { value: 2, price: 1600 }],
  },
} as const satisfies Record<string, Upgrade>;

export type UpgradeId = keyof typeof UPGRADES;
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[]; // in the order of the shop
