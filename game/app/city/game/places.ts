import { ENEMIES } from "../config/enemies";
import { PLACES, STARS, type Star } from "../config/threat";

// How many enemies of each tier (index into ENEMIES) may be alive at the same time with this many stars (table: of the map). The star's
// newest tier gets a few places, the one before it a few more, and the weaker ones share the rest evenly.
// One is about 8,000 triangles (the officer 13,300) and 4 draw calls (he 5).
// Pure, so it is unit tested. Numbers are in config/threat.ts.
export function placesAt(stars: number, table: readonly Star[] = STARS): number[] {
  const out = ENEMIES.map(() => 0);
  const newest = stars - 1;
  let left = table[newest].maxAlive;
  for (let tier = newest; tier >= 0; tier--) {
    const share = tier === newest ? PLACES.newest : tier === newest - 1 ? PLACES.second : Math.ceil(left / (tier + 1));
    out[tier] = tier === 0 ? left : share; // the weakest take what is left
    left -= out[tier];
  }
  return out;
}
