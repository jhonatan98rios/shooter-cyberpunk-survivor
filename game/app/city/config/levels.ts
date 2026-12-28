import type { MapName } from "../maps/names";

// The levels "Play" offers in the main menu, in order. With only one it starts at once; with more the player chooses
// (hud/LevelMenu.tsx).

export type Level = { map: MapName; name: string; description: string; picture: string }; // picture: 16:9

export const LEVELS: readonly Level[] = [
  { map: "downtown", name: "Downtown", description: "Towers, neon and wide avenues. All of it can come down.", picture: "/menu/level-downtown.webp" },
  { map: "suburb", name: "Suburb", description: "Low roofs, close together: bring the super jump. Unfinished, nobody comes here yet.", picture: "/menu/level-suburb.webp" },
];

export const levelUrl = ({ map }: Level) => (map === "downtown" ? "/city?mode=fps" : `/city?map=${map}&mode=fps`);
