// The names of the maps, for the URL. Apart from the maps themselves, so that the menu does not load them.
const NAMES = ["downtown", "suburb", "desert"] as const;
export type MapName = (typeof NAMES)[number];
export const isMapName = (v: unknown): v is MapName => (NAMES as readonly unknown[]).includes(v);
