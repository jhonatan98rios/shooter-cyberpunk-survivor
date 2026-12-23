import { PLAYER } from "../config/player";
import { LEVELING, UPGRADES } from "../config/progression";
import type { WeaponType } from "../weapons/types";

// The player's attributes at a level. The player, the movement and the weapon read these, never the base
// numbers in config/. Upgrades that are not levels (health cards, later powers) belong here too. Pure.

export type PlayerStats = {
  // These four multiply the numbers of whatever weapon is in the hands (weaponAt).
  damage: number;
  shotInterval: number;
  reloadTime: number;
  magSize: number;
  maxHp: number;
  armor: number; // 0..1: share of the incoming damage removed
  moveScale: number; // multiplies walk and run speed
};

// healthCards: how many health upgrades he took.
export function statsAt(level: number, healthCards = 0): PlayerStats {
  const n = Math.max(0, level - 1);
  const { perLevel: P, limits: L } = LEVELING;
  return {
    damage: 1 + P.damage * n,
    shotInterval: Math.max(L.shotInterval, P.shotInterval ** n),
    reloadTime: P.reloadTime ** n,
    magSize: 1 + P.magSize * n,
    maxHp: Math.round((PLAYER.hp + P.maxHp * n) * (1 + UPGRADES.health * healthCards)),
    armor: Math.min(L.armor, P.armor * n),
    moveScale: 1 + Math.min(L.move, P.move * n),
  };
}

export type WeaponStats = Pick<PlayerStats, "damage" | "shotInterval" | "reloadTime" | "magSize">;

// A weapon in the hands of this player: damage per bullet, seconds, seconds, rounds.
export function weaponAt(type: WeaponType, s: PlayerStats): WeaponStats {
  return {
    damage: type.damage * s.damage,
    shotInterval: type.cooldown * s.shotInterval,
    reloadTime: type.reloadTime * s.reloadTime,
    magSize: Math.floor(type.magSize * s.magSize + 1e-6), // the margin is for sums like 12 * (1 + 1/12)
  };
}
