import { ASSETS, type AssetKey } from "../../config/assets";
import { BOSS } from "../../config/machines";
import type { Pose } from "../../cars/car";
import type { Rect } from "../../core/collision";
import { createNav, hasLineOfSight, type Point, type Road } from "../../enemies/nav";
import { footprint, shapeOf, type Lot, type Side } from "../lot";
import type { View } from "../types";
import { createDunes, HALF, type Clearing } from "./dunes";

// The desert (docs/desert.md): wide dunes with groups of ruins, the city far away in the north (-Z), and the line around it that
// the city put up when it moved the people out. Pure, so it is unit tested. Units: metres.

// ---- Ruins ----
type Ruin = readonly [asset: AssetKey, side: Side, x: number, z: number]; // x, z: its middle, from the middle of the group
type Group = Clearing & { ruins: readonly Ruin[]; fires: readonly Point[] }; // fires: camps of the Urubus, the same way

export const GROUPS: readonly Group[] = [
  // where he comes in: the tower that broke, and its upper half in front of it
  { x: -20, z: 190, r: 62, ruins: [["ruin_tower", "S", -62, -8], ["ruin_tower_top", "E", 34, -46], ["ruin_house", "E", 58, 22], ["ruin_offices", "S", -14, -72]], fires: [{ x: 38, z: 8 }, { x: -30, z: -40 }] },
  // the old square
  { x: 60, z: -30, r: 72, ruins: [["ruin_bank", "S", 0, -38], ["ruin_station", "E", 66, 26], ["ruin_house", "N", -52, 46], ["ruin_site", "W", -66, -14]], fires: [{ x: 14, z: 16 }, { x: -34, z: -30 }] },
  // where people lived
  { x: -290, z: 90, r: 76, ruins: [["ruin_block", "S", 0, -34], ["ruin_block", "E", 62, 40], ["ruin_house", "N", -44, 24], ["ruin_house", "W", -20, 50], ["ruin_house", "S", -66, 58]], fires: [{ x: 14, z: 8 }, { x: -46, z: 42 }] },
  { x: 300, z: 120, r: 70, ruins: [["ruin_mall", "S", 6, -30], ["ruin_offices", "W", -56, 10], ["ruin_house", "N", 40, 30], ["ruin_site", "N", -10, 54]], fires: [{ x: 10, z: 12 }] },
  { x: -230, z: -190, r: 78, ruins: [["ruin_tower", "E", 48, -26], ["ruin_block", "N", -30, 26], ["ruin_offices", "S", -56, -40], ["ruin_house", "E", 8, -50]], fires: [{ x: 4, z: -16 }] },
  { x: 250, z: -220, r: 74, ruins: [["ruin_station", "S", -40, -20], ["ruin_tower_top", "S", 36, 22], ["ruin_site", "E", 60, -40], ["ruin_house", "W", -14, 40]], fires: [{ x: 6, z: 2 }, { x: 40, z: -30 }] },
  { x: 10, z: -262, r: 58, ruins: [["ruin_mall", "E", -46, 4], ["ruin_offices", "N", 24, 30], ["ruin_tower", "W", 50, -30]], fires: [{ x: 4, z: -6 }] },
  // far out, nearly gone
  { x: -390, z: 280, r: 34, ruins: [["ruin_house", "S", -14, -8], ["ruin_offices", "E", 18, 10]], fires: [] },
  { x: 400, z: -40, r: 36, ruins: [["ruin_house", "W", 10, -14], ["ruin_house", "N", -16, 12]], fires: [{ x: 0, z: 0 }] },
  { x: 180, z: 285, r: 36, ruins: [["ruin_site", "S", 4, 0], ["ruin_house", "E", -28, 12]], fires: [] },
  { x: -400, z: -60, r: 34, ruins: [["ruin_tower_top", "W", 0, 0]], fires: [] },
];

export const dunes = createDunes(GROUPS);

// Level with the sand where that is lowest around it, or nearly: the blocks at its foot would hang in the air there.
const OVER = 0.4; // m above the lowest sand under it
function put(id: string, [asset, side, dx, dz]: Ruin, g: Group): Lot {
  const { w, d, buried = 0 } = ASSETS[asset];
  const [x, z] = [g.x + dx, g.z + dz];
  const alongX = side === "N" || side === "S";
  const front = side === "N" || side === "W" ? d / 2 : -d / 2;
  const lot: Lot = { id, asset, side, c: alongX ? x : z, line: (alongX ? z : x) + front, w, d };
  const { x0, x1, z0, z1 } = footprint(lot);
  const under: number[] = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) under.push(dunes(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4));
  return { ...lot, y: Math.min(...under) + OVER - buried };
}
export const RUINS: Lot[] = GROUPS.flatMap((g, i) => g.ruins.map((r, k) => put(`G${i + 1}R${k + 1}`, r, g)));
export const WALLS: Rect[] = RUINS.flatMap(shapeOf);
export const FIRES: Point[] = GROUPS.flatMap((g) => g.fires.map((f) => ({ x: g.x + f.x, z: g.z + f.z })));

// ---- The line ----
const LINE = 0.4; // m thick
export const FENCES = [
  ...[-1, 1].map((s) => ({ x: s * HALF.x, z: 0, sx: LINE, sz: 2 * HALF.z + LINE })),
  ...[-1, 1].map((s) => ({ x: 0, z: s * HALF.z, sx: 2 * HALF.x + LINE, sz: LINE })),
];

// ---- Ways ----
// Open ground: a grid of ways as wide as the space between them, so that everywhere is on one. Where a ruin stands in
// the middle of a way it is cut, and they walk around by the next one.
const WAY = { every: 37.5, edge: 18.75, body: 1.2 }; // m. body: half of what has to fit through
const lines = (half: number) => Array.from({ length: Math.round((2 * (half - WAY.edge)) / WAY.every) + 1 }, (_, i) => -half + WAY.edge + i * WAY.every);
const XS = lines(HALF.x);
const ZS = lines(HALF.z - 12.5); // 675 m of the 700
function ways(axis: "x" | "z", centre: number, nodes: Point[], body: number): Road[] {
  const free = (a: Point, b: Point) => hasLineOfSight(a, b, WALLS, body);
  const parts: Point[][] = [];
  nodes.forEach((n, i) => {
    if (!free(n, { x: n.x + 0.01, z: n.z })) return; // inside a ruin
    if (i > 0 && parts.length && parts.at(-1)!.at(-1) === nodes[i - 1] && free(nodes[i - 1], n)) parts.at(-1)!.push(n);
    else parts.push([n]);
  });
  const at = (p: Point) => (axis === "x" ? p.x : p.z);
  return parts.map((on) => ({ axis, centre, min: at(on[0]) - WAY.edge, max: at(on.at(-1)!) + WAY.edge, half: WAY.edge, nodes: on }));
}
const crossings = ZS.map((z) => XS.map((x): Point => ({ x, z })));
const grid = (body: number) => createNav([...ZS.map((z, j) => ways("x", z, crossings[j], body)), ...XS.map((x, i) => ways("z", x, crossings.map((row) => row[i]), body))].flat());
export const NAV = grid(WAY.body);
export const BIG_NAV = grid(BOSS.clearance); // of the boss: it does not fit between all the ruins

// On the crest of the last dune before the first ruins, looking at the city.
const CREST = Array.from({ length: 90 }, (_, i) => 250 + i).reduce((best, z) => (dunes(6, z) > dunes(6, best) ? z : best));
export const START: Pose = { x: 6, z: CREST, yaw: 0 };

const eye = dunes(START.x, START.z) + 1.7;
export const VIEWS: Record<"aerial" | "street" | "top", View> = {
  aerial: { pos: [120, 90, 420], target: [0, 20, 0], fog: 0.0012 },
  street: { pos: [START.x, eye, START.z], target: [START.x, eye + 4, START.z - 60], fog: 0.0042 },
  top: { pos: [0, 900, 0.01], target: [0, 0, 0], fog: 0.0002 },
};
