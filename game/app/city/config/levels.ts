import type { MapName } from "../maps/names";

// The levels "Play" offers in the main menu, in order. With only one it starts at once; with more the player chooses
// (hud/LevelMenu.tsx).

export type Level = { map: MapName; name: string; description: string; picture: string; cutscene?: string }; // picture: 16:9
// cutscene: the video that opens it; without one, the loading screen. Browsers keep it for a year without asking again
// (next.config.ts), so a changed video needs a new name: raise the number.

export const LEVELS: readonly Level[] = [
  { map: "downtown", name: "Downtown", description: "Towers, neon and wide avenues. All of it can come down.", picture: "/menu/level-downtown.webp", cutscene: "/cutscenes/downtown.v1.mp4" },
  { map: "suburb", name: "Suburb", description: "Low roofs, close together: bring the super jump. From three stars on, so do they.", picture: "/menu/level-suburb.webp", cutscene: "/cutscenes/suburb.v1.mp4" },
  // in development (docs/desert.md)
  { map: "desert", name: "Desert", description: "Open sand where part of the city used to stand. At five stars something huge comes: only its end is a way out.", picture: "/menu/level-desert.webp", cutscene: "/cutscenes/desert.v1.mp4" },
];

// For testing: every level is open from the start. false before a release.
export const ALL_LEVELS_OPEN: boolean = true;

const before = (map: MapName): Level | undefined => LEVELS[LEVELS.findIndex((l) => l.map === map) - 1];
export const nextLevel = (map: MapName): Level | undefined => LEVELS[LEVELS.findIndex((l) => l.map === map) + 1];

// The level he has to win first, null when this one is open. badges: the maps he has won.
export function lockedBy(map: MapName, badges: readonly MapName[], allOpen = ALL_LEVELS_OPEN): Level | null {
  if (allOpen) return null;
  const needs = before(map);
  return needs && !badges.includes(needs.map) ? needs : null;
}

// The videos of the levels he can play, for the menu to download ahead.
export const openCutscenes = (badges: readonly MapName[], allOpen = ALL_LEVELS_OPEN) => LEVELS.filter((l) => !lockedBy(l.map, badges, allOpen)).flatMap((l) => l.cutscene ?? []);

export const levelUrl = ({ map }: Level) => (map === "downtown" ? "/city?mode=fps" : `/city?map=${map}&mode=fps`);
