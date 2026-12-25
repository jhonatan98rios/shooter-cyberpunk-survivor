import { PLAYER } from "../config/player";
import { LEVELING, UPGRADES } from "../config/progression";
import type { WeaponType } from "../weapons/types";

// The player's attributes at a level. The player, the movement and the weapon read these, never the base
// numbers in config/. Upgrades that are not levels (health cards, later powers) belong here too. Pure.

export type PlayerStats = {
  // These two multiply the numbers of whatever weapon is in the hands (weaponAt).
  damage: number;
  reloadTime: number;
  maxHp: number;
  armor: number; // 0..1: share of the incoming damage removed
  moveScale: number; // multiplies walk and run speed
};

// healthCards: how many health upgrades he took.
export function statsAt(level: number, healthCards = 0): PlayerStats {
  const n = Math.max(0, level - 1);
  const { atMaxLevel: M, perLevel: P, limits: L, maxLevel } = LEVELING;
  const grown = n / (maxLevel - 1); // 0 at level 1, 1 at the last one
  return {
    damage: 1 + (M.damage - 1) * grown,
    reloadTime: 1 / (1 + (M.reloadSpeed - 1) * grown),
    maxHp: Math.round((PLAYER.hp + P.maxHp * n) * (1 + UPGRADES.health * healthCards)),
    armor: Math.min(L.armor, P.armor * n),
    moveScale: 1 + Math.min(L.move, P.move * n),
  };
}

export type WeaponStats = Pick<PlayerStats, "damage" | "reloadTime">;

// A weapon in the hands of this player: damage per bullet, seconds. The magazine and the time
// between shots are the weapon's own, whoever holds it.
export function weaponAt(type: WeaponType, s: PlayerStats): WeaponStats {
  return {
    damage: type.damage * s.damage,
    reloadTime: type.reloadTime * s.reloadTime,
  };
}
