// Money: what a run pays and what the shop sells. A first guess, to tune by playing (docs/cyberpunk-features.md).

export const PAY = {
  perXp: 5, // $ for each XP a kill gives, so a new enemy needs no price of its own
  horde: 50, // $ for each horde survived
} as const;

export type ShopItem = { name: string; description: string; price: number; note?: string };

// Bought once, owned for good.
export const ITEMS = {
  carHack: {
    name: "Car hack",
    description: "Take over a car from a distance: it drives in circles and runs over whoever is near.",
    price: 500,
    note: "Not in the city yet: it will work as soon as it is.", // until phase 2 of the plan is built
  },
} as const satisfies Record<string, ShopItem>;

export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[]; // in the order of the shop
