import { DESERT } from "./desert";
import { DOWNTOWN } from "./downtown";
import type { MapName } from "./names";
import { SUBURB } from "./suburb";
import type { CityMap } from "./types";

export const MAPS: Record<MapName, CityMap> = { downtown: DOWNTOWN, suburb: SUBURB, desert: DESERT };
