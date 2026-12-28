import { ASSETS, type AssetKey } from "../config/assets";
import { LOT_Y } from "../config/world";
import type { Rect } from "../core/collision";

// A place for one building, on any map.

export type Side = "N" | "S" | "E" | "W";

// side = where the lot sits; its front always faces the street it belongs to.
//   N / S: on an avenue, north / south of it (front faces the avenue, front edge on z = line)
//   E / W: on a connector or side avenue, east / west of it (front faces the street, front edge on x = line)
export type Lot = {
  id: string;
  asset: AssetKey;
  side: Side;
  c: number; //    centre along the street (x for N/S, z for E/W)
  line: number; // ABSOLUTE coordinate of the front edge on the perpendicular axis (z for N/S, x for E/W)
  w: number; //    planned width along the street
  d: number; //    depth away from the street
  y?: number; //   m, the ground it stands on, LOT_Y if missing
};

// Ground footprint of a lot: the front edge is on `line`, the depth runs away from the street.
export function footprint(l: Lot): Rect {
  if (l.side === "N") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line - l.d, z1: l.line };
  if (l.side === "S") return { x0: l.c - l.w / 2, x1: l.c + l.w / 2, z0: l.line, z1: l.line + l.d };
  if (l.side === "E") return { x0: l.line, x1: l.line + l.d, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
  return { x0: l.line - l.d, x1: l.line, z0: l.c - l.w / 2, z1: l.c + l.w / 2 };
}

// What of its building is in people's way (ASSETS.solids), the whole footprint if nothing is known about it.
export function shapeOf(l: Lot): Rect[] {
  const { solids } = ASSETS[l.asset];
  if (!solids) return [footprint(l)];
  const turned = l.side === "S" || l.side === "W" ? -1 : 1; // the model's x runs against the axis of the street
  const back = l.side === "N" || l.side === "W" ? -1 : 1;
  return solids.map(({ x, d, top, ledge }): Rect => {
    const [a0, a1] = x.map((v) => l.c + turned * v).sort((a, b) => a - b);
    const [b0, b1] = d.map((v) => l.line + back * v).sort((a, b) => a - b);
    const area = l.side === "N" || l.side === "S" ? { x0: a0, x1: a1, z0: b0, z1: b1 } : { x0: b0, x1: b1, z0: a0, z1: a1 };
    return { ...area, ...(top !== undefined && { top: top + (l.y ?? LOT_Y) }), ...(ledge && { ledge }) };
  });
}
