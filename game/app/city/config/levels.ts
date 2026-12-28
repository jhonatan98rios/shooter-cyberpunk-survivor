import type { MapName } from "../maps/names";

// The levels "Play" offers in the main menu, in order. With only one it starts at once; with more the player chooses
// (hud/LevelMenu.tsx).

export type Level = { map: MapName; name: string; description: string; picture: string }; // picture: 16:9

export const LEVELS: readonly Level[] = [
  { map: "downtown", name: "Downtown", description: "Towers, neon and wide avenues. All of it can come down.", picture: "/menu/level-downtown.webp" },
  { map: "suburb", name: "Suburb", description: "Low roofs, close together: bring the super jump. From three stars on, so do they.", picture: "/menu/level-suburb.webp" },
];

const before = (map: MapName): Level | undefined => LEVELS[LEVELS.findIndex((l) => l.map === map) - 1];
export const nextLevel = (map: MapName): Level | undefined => LEVELS[LEVELS.findIndex((l) => l.map === map) + 1];

// The level he has to win first, null when this one is open. badges: the maps he has won.
export function lockedBy(map: MapName, badges: readonly MapName[]): Level | null {
  const needs = before(map);
  return needs && !badges.includes(needs.map) ? needs : null;
}

export const levelUrl = ({ map }: Level) => (map === "downtown" ? "/city?mode=fps" : `/city?map=${map}&mode=fps`);
