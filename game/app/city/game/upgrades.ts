import { UPGRADES } from "../config/progression";
import { WEAPON_LIMIT, type WeaponId } from "../config/weapons";
import type { Loadout } from "../weapons/loadout";

// The cards of a level-up: he takes one of them. Pure.

export type Upgrade = { kind: "weapon"; id: WeaponId } | { kind: "health" };

// The weapon is always the same one for now; it will be drawn at random.
export function offer(owned: Loadout): Upgrade[] {
  const id = UPGRADES.weapon;
  const fits = owned.length < WEAPON_LIMIT && !owned.includes(id);
  return [...(fits ? [{ kind: "weapon", id } as const] : []), { kind: "health" }];
}
