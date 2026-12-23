import { WEAPON_LIMIT, type WeaponId } from "../config/weapons";

// The weapons the player carries, in slot order. Pure.

export type Loadout = readonly WeaponId[];

// The weapon in a slot: the first free one, or the one given, whose weapon it replaces.
// Null when it does not fit or he already has it.
export function put(owned: Loadout, id: WeaponId, slot = owned.length): Loadout | null {
  if (owned.includes(id) || slot < 0 || slot >= WEAPON_LIMIT) return null;
  return slot >= owned.length ? [...owned, id] : owned.map((w, i) => (i === slot ? id : w));
}

// The next or previous weapon he has, round and round.
export const neighbour = (owned: Loadout, id: WeaponId, step: 1 | -1): WeaponId => owned[(owned.indexOf(id) + step + owned.length) % owned.length];
