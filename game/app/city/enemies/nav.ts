import type { Rect } from "../core/collision";
import { AVENUES, CONNECTOR_X, CONNECTOR_Z0, CROSS_LEN, NORTH_STUB_X, nearestRoad, SIDE_X } from "../maps/downtown/plan";

// Navigation for enemies. The map is a few long straight roads, so the "navmesh" is a road graph:
// nodes are the junction centres and the four bends (plus the end of the north stub), edges are the road pieces between
// neighbouring nodes. `findPath` tells an enemy which junctions to walk through to reach a target on
// another road; `hasLineOfSight` tells it when it can stop following them and walk straight.
// Pure (no Three.js), so it is unit tested. Units: metres.

export type Point = { x: number; z: number };

// ---- Line of sight ---------------------------------------------------------------------------
// True when the segment a-b does not touch any rectangle once each is grown by `radius` (so a body of
// that radius fits along the whole line). Touching an edge exactly does not count as blocked.
export function hasLineOfSight(a: Point, b: Point, rects: readonly Rect[], radius = 0): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lowX = Math.min(a.x, b.x) - radius;
  const highX = Math.max(a.x, b.x) + radius;
  const lowZ = Math.min(a.z, b.z) - radius;
  const highZ = Math.max(a.z, b.z) + radius;
  for (const q of rects) {
    if (q.x1 <= lowX || q.x0 >= highX || q.z1 <= lowZ || q.z0 >= highZ) continue; // the segment's box misses it
    // slab test, one axis at a time: t0..t1 is the part of the segment inside the grown rectangle
    let t0 = 0;
    let t1 = 1;
    if (Math.abs(dx) < 1e-9) {
      if (a.x <= q.x0 - radius || a.x >= q.x1 + radius) continue;
    } else {
      const s0 = (q.x0 - radius - a.x) / dx;
      const s1 = (q.x1 + radius - a.x) / dx;
      t0 = Math.max(t0, Math.min(s0, s1));
      t1 = Math.min(t1, Math.max(s0, s1));
    }
    if (Math.abs(dz) < 1e-9) {
      if (a.z <= q.z0 - radius || a.z >= q.z1 + radius) continue;
    } else {
      const s0 = (q.z0 - radius - a.z) / dz;
      const s1 = (q.z1 + radius - a.z) / dz;
      t0 = Math.max(t0, Math.min(s0, s1));
      t1 = Math.min(t1, Math.max(s0, s1));
    }
    if (t0 < t1) return false;
  }
  return true;
}

// ---- Road graph ------------------------------------------------------------------------------
// A Line is one road (the same ones `nearestRoad` reports) with the nodes that sit on it, sorted along it.
type Line = { axis: "x" | "z"; centre: number; min: number; nodes: number[] };

const xs = [-SIDE_X, ...CONNECTOR_X, SIDE_X].sort((a, b) => a - b); // every street that joins A1 and A2, side avenues included
export const NAV_NODES: Point[] = [];
const addNode = (x: number, z: number) => NAV_NODES.push({ x, z }) - 1;

const avenueNodes = AVENUES.map((a) => xs.map((x) => addNode(x, a.z)));
const LINES: Line[] = [
  ...AVENUES.map((a, i): Line => ({ axis: "x", centre: a.z, min: -SIDE_X, nodes: avenueNodes[i] })),
  ...xs.map((x, i): Line => ({ axis: "z", centre: x, min: CONNECTOR_Z0, nodes: avenueNodes.map((row) => row[i]) })), // A1 then A2: ascending z
  { axis: "z", centre: NORTH_STUB_X, min: -CROSS_LEN, nodes: [addNode(NORTH_STUB_X, -CROSS_LEN), avenueNodes[0][xs.indexOf(NORTH_STUB_X)]] },
];

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
type Edge = [number, number, number]; // node, node, length in metres
export const NAV_EDGES: Edge[] = LINES.flatMap((l) => l.nodes.slice(1).map((n, i): Edge => [l.nodes[i], n, dist(NAV_NODES[l.nodes[i]], NAV_NODES[n])]));

const lineOf = (r: ReturnType<typeof nearestRoad>) => LINES.find((l) => l.axis === r.axis && l.centre === r.centre && l.min === r.min) as Line;

// The nodes a point on `line` can walk to directly: the one behind it and the one ahead (just one past the ends).
function neighbours(line: Line, p: Point): number[] {
  const along = line.axis === "x" ? p.x : p.z;
  const at = (n: number) => (line.axis === "x" ? NAV_NODES[n].x : NAV_NODES[n].z);
  let behind = -1;
  let ahead = -1;
  for (const n of line.nodes) {
    if (at(n) <= along) behind = n;
    else if (ahead < 0) ahead = n;
  }
  return [behind, ahead].filter((n) => n >= 0);
}

// The route from `from` to `to` through the junctions, and how long it is. Each point is attached to the road it is
// nearest to. Same road: no waypoints and the straight distance. Infinity (and no waypoints) when there is no way.
function route(from: Point, to: Point): { path: Point[]; length: number } {
  const ra = nearestRoad(from.x, from.z);
  const rb = nearestRoad(to.x, to.z);
  if (ra.axis === rb.axis && ra.centre === rb.centre && ra.min === rb.min) return { path: [], length: dist(from, to) };

  // two extra nodes for the endpoints, joined to the nodes next to them on their road
  const n = NAV_NODES.length;
  const pts = [...NAV_NODES, from, to];
  const edges: Edge[] = [...NAV_EDGES];
  for (const [id, p, r] of [[n, from, ra], [n + 1, to, rb]] as const) for (const m of neighbours(lineOf(r), p)) edges.push([id, m, dist(p, pts[m])]);

  // Dijkstra: tiny graph, so a linear scan for the closest unvisited node is enough
  const best = pts.map(() => Infinity);
  const prev = pts.map(() => -1);
  const done = pts.map(() => false);
  best[n] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < pts.length; i++) if (!done[i] && best[i] < Infinity && (u < 0 || best[i] < best[u])) u = i;
    if (u < 0 || u === n + 1) break;
    done[u] = true;
    for (const [a, b, len] of edges) {
      const v = a === u ? b : b === u ? a : -1;
      if (v >= 0 && best[u] + len < best[v]) {
        best[v] = best[u] + len;
        prev[v] = u;
      }
    }
  }
  if (prev[n + 1] < 0) return { path: [], length: Infinity };
  const path: Point[] = [];
  for (let v = prev[n + 1]; v !== n; v = prev[v]) path.unshift(pts[v]);
  return { path, length: best[n + 1] };
}

// Junction centres to walk through, in order, to get from `from` to `to`; empty when both are on the same road
// (walk straight) or when there is no way.
export const findPath = (from: Point, to: Point): Point[] => route(from, to).path;

// How far it is to walk from `from` to `to` along the roads: the straight distance on the same road, otherwise
// the length of the route through the junctions. Never shorter than the straight line.
export const pathLength = (from: Point, to: Point): number => route(from, to).length;

// Where to walk along the road `p` is nearest to when `p` itself is not in sight (a target in an alley or behind a
// fence): the point on that road's centre line level with `p`. The road is open, so he gets as near as he can.
export function roadPoint(p: Point): Point {
  const r = nearestRoad(p.x, p.z);
  const clamp = (v: number) => Math.min(r.max, Math.max(r.min, v));
  return r.axis === "x" ? { x: clamp(p.x), z: r.centre } : { x: r.centre, z: clamp(p.z) };
}
