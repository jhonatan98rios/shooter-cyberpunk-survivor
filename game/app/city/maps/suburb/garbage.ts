import { ASSETS } from "../../config/assets";
import { KERB_H } from "../../config/world";
import type { Lot } from "../lot";
import { SIDES, STREET_HALF, STREET_Z } from "./plan";

// The garbage nobody collects (docs/suburb.md): skips on the parking strips, piles on the kerb side of the sidewalks, all
// with their front to the street. Something to hide behind and to stand on; nothing breaks it. The places are picked by
// hand, clear of the parked cars, the lamps, the crossings, the shops, every way on foot and the neon lights,
// which would burn them out (garbage.test.ts).
// Pure, so it is unit tested. Units: metres.

// x of each, for the north and the south street, on the north and the south side of it
const SKIPS = [[[58.5], [-87]], [[-40], [95]]];
const PILES = [[[-92, -36, 5, 89], [-57, 11, 40, 93]], [[-91, -10, 38, 59], [-88, -54, 12, 61]]];

const SKIP_BACK = 2.82; // from the front of its litter to 0.1 behind the pins on its back: that is where the kerb is
const PILE_IN = 0.15; // from the kerb

const along = (asset: "skip_01" | "pile_01", places: number[][][], y: number, line: number): Lot[] =>
  places.flatMap((sides, street) =>
    sides.flatMap((xs, side) =>
      xs.map((x): Lot => ({ id: `${asset}_${street}${side}_${x}`, asset, side: side ? "S" : "N", c: x, line: SIDES[street] * STREET_Z + SIDES[side] * line, w: ASSETS[asset].w, d: ASSETS[asset].d, y })),
    ),
  );

export const GARBAGE: Lot[] = [...along("skip_01", SKIPS, 0, STREET_HALF - SKIP_BACK), ...along("pile_01", PILES, KERB_H, STREET_HALF + PILE_IN)];
