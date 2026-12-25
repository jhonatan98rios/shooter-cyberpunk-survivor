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

export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[]; // in the order of the shop
