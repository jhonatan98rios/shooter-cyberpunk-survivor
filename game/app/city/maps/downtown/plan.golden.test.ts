import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { parkingSpots } from "./parking";
import { PANAMERA } from "../../config/cars";
import { NAV_NODES } from "../../enemies/nav";
import { ASPHALT, BENDS, FENCES, JUNCTIONS, LOT_GROUNDS, LOTS, MEDIANS, ROADS, SIDEWALKS, VIEWS } from "./plan";

// The downtown map exactly as it is: how many of each thing, and a fingerprint of all their numbers. A change to the code
// around the map must not move a single one. After a change to the map itself, on purpose, write the new values here.

const print = (list: unknown) => createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 16);

describe("downtown stays as it is", () => {
  const roads = ROADS.map(({ axis, centre, min, max, half }) => ({ axis, centre, min, max, half }));
  for (const [name, list, count, fingerprint] of [
    ["lots", LOTS, 132, "960751aebed570b6"],
    ["fences", FENCES, 141, "2624f65ee4fb05c1"],
    ["roads", roads, 8, "0d4c3b31c62aa809"],
    ["junctions the enemies walk through", NAV_NODES, 11, "e413719e0ed7554d"],
    ["parked cars", parkingSpots(PANAMERA), 86, "97f24af04d126383"],
    ["asphalt", ASPHALT, 12, "91e13d8d0904fec4"],
    ["sidewalks", SIDEWALKS, 24, "f91048df47862c17"],
    ["medians", MEDIANS, 10, "48d37dd5f503897e"],
    ["lot ground", LOT_GROUNDS, 10, "42d0155dcabfea9e"],
    ["bends", BENDS, 4, "eae72930d9ed8919"],
    ["junctions", JUNCTIONS, 6, "f1bc9e14a37d2b5f"],
    ["camera views", Object.entries(VIEWS), 7, "b79cdef6b754986c"],
  ] as const) {
    test(name, () => {
      expect([list.length, print(list)]).toEqual([count, fingerprint]);
    });
  }
});
