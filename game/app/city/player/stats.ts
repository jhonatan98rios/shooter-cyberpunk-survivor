import { PLAYER } from "../config/player";
import { LEVELING } from "../config/progression";
import { PISTOL } from "../config/weapons";

// The player's attributes at a level. The player, the movement and the weapon read these, never the base
// numbers in config/. Upgrades that are not levels (cards, powers) belong here too. Pure.

export type PlayerStats = {
  damage: number; // per hit
  shotInterval: number; // s
  reloadTime: number; // s
  magSize: number;
  maxHp: number;
  armor: number; // 0..1: share of the incoming damage removed
  moveScale: number; // multiplies walk and run speed
};

export function statsAt(level: number): PlayerStats {
  const n = Math.max(0, level - 1);
  const { perLevel: P, limits: L } = LEVELING;
  return {
    damage: PISTOL.damage * (1 + P.damage * n),
    shotInterval: Math.max(L.shotInterval, PISTOL.cooldown * P.shotInterval ** n),
    reloadTime: PISTOL.reloadTime * P.reloadTime ** n,
    magSize: PISTOL.magSize + P.magSize * n,
    maxHp: PLAYER.hp + P.maxHp * n,
    armor: Math.min(L.armor, P.armor * n),
    moveScale: 1 + Math.min(L.move, P.move * n),
  };
}
