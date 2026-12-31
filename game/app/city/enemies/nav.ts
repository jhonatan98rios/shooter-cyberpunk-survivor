import type { Rect } from "../core/collision";
import { hillBetween } from "../core/ground";

// Navigation for enemies. A map is a few long straight roads, so the "navmesh" is a road graph: nodes are the junction
// centres, bends and dead ends, edges are the road pieces between neighbouring nodes. Each map lists its roads
// (maps/), `createNav` makes the graph. `findPath` tells an enemy which junctions to walk through to reach a target on
// another road; `hasLineOfSight` tells it when it can stop following them and walk straight.
// Pure (no Three.js), so it is unit tested. Units: metres.

export type Point = { x: number; z: number };
export type Sight = Point & { y?: number }; // y: m, height of the eyes

// ---- Line of sight ---------------------------------------------------------------------------
// True when the segment a-b does not touch any rectangle once each is grown by `radius` (so a body of
// that radius fits along the whole line). Touching an edge exactly does not count as blocked.
// With the height of both ends the line may pass over a rectangle with a roof; without, every one is in the way. Then a hill can be in
// the way too (core/ground.ts).
export function hasLineOfSight(a: Sight, b: Sight, rects: readonly Rect[], radius = 0): boolean {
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
    if (t0 >= t1) continue;
    if (q.top !== undefined && a.y !== undefined && b.y !== undefined && a.y + (b.y - a.y) * (b.y < a.y ? t1 : t0) >= q.top) continue; // over its roof
    return false;
  }
  return !hillBetween(a, b);
}

// ---- Road graph ------------------------------------------------------------------------------
export type Road = {
  axis: "x" | "z"; //  the way it runs
  centre: number; //   of its asphalt, on the other axis
  min: number; //      from here ...
  max: number; //      ... to here along its axis
  half: number; //     from the centre to a kerb
  nodes: Point[]; //   junctions, bends and dead ends on it, in order from min to max. Roads that meet share a point
  straight?: [number, number]; // the part of it that is not a bend, when that is not all of it
};

export type Nav = {
  roads: readonly Road[];
  nodes: readonly Point[];
  edges: readonly Edge[];
  nearestRoad: (x: number, z: number) => Road; // on a tie the first one in `roads`
  // Junction centres to walk through, in order, to get from `from` to `to`; empty when both are on the same road
  // (walk straight) or when there is no way.
  findPath: (from: Point, to: Point) => Point[];
  // How far it is to walk from `from` to `to` along the roads: the straight distance on the same road, otherwise
  // the length of the route through the junctions. Never shorter than the straight line.
  pathLength: (from: Point, to: Point) => number;
  measure: (from: Point) => (to: Point) => number; // the same for many places from one: one search for all of them
  roadPoint: (p: Point) => Point;
};

type Edge = readonly [number, number, number]; // node, node, length in metres

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export function createNav(roads: readonly Road[]): Nav {
  const nodes: Point[] = [];
  const indexOf = (p: Point) => {
    const i = nodes.findIndex((n) => n.x === p.x && n.z === p.z);
    return i < 0 ? nodes.push(p) - 1 : i;
  };
  const nodesOn = new Map(roads.map((r) => [r, r.nodes.map(indexOf)])); // per road, sorted along it
  const edges: Edge[] = [...nodesOn.values()].flatMap((on) => on.slice(1).map((n, i): Edge => [on[i], n, dist(nodes[on[i]], nodes[n])]));

  const links = nodes.map((_, n) => edges.flatMap(([a, b, len]): [number, number][] => (a === n ? [[b, len]] : b === n ? [[a, len]] : [])));

  function nearestRoad(x: number, z: number): Road {
    let best = roads[0];
    let bestD = Infinity;
    for (const r of roads) {
      const along = r.axis === "x" ? x : z;
      const across = r.axis === "x" ? z : x;
      const d = Math.hypot(Math.max(r.min - along, 0, along - r.max), Math.max(Math.abs(across - r.centre) - r.half, 0));
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  // The nodes a point on `road` can walk to directly: the one behind it and the one ahead (just one past the ends).
  function neighbours(road: Road, p: Point): number[] {
    const along = road.axis === "x" ? p.x : p.z;
    const at = (n: number) => (road.axis === "x" ? nodes[n].x : nodes[n].z);
    let behind = -1;
    let ahead = -1;
    for (const n of nodesOn.get(road)!) {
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
    if (ra === rb) return { path: [], length: dist(from, to) };

    // two extra nodes for the endpoints, joined to the nodes next to them on their road
    const n = nodes.length;
    const pts = [...nodes, from, to];
    const ends = new Map<number, [number, number][]>([[n, []], [n + 1, []]]); // what they add to the links
    for (const [id, p, r] of [[n, from, ra], [n + 1, to, rb]] as const)
      for (const m of neighbours(r, p)) {
        const len = dist(p, pts[m]);
        ends.get(id)!.push([m, len]);
        ends.set(m, [...(ends.get(m) ?? []), [id, len]]);
      }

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
      for (const list of [links[u], ends.get(u)])
        for (const [v, len] of list ?? [])
          if (best[u] + len < best[v]) {
            best[v] = best[u] + len;
            prev[v] = u;
          }
    }
    if (prev[n + 1] < 0) return { path: [], length: Infinity };
    const path: Point[] = [];
    for (let v = prev[n + 1]; v !== n; v = prev[v]) path.unshift(pts[v]);
    return { path, length: best[n + 1] };
  }

  function measure(from: Point): (to: Point) => number {
    const start = nearestRoad(from.x, from.z);
    const best = nodes.map(() => Infinity);
    for (const m of neighbours(start, from)) best[m] = dist(from, nodes[m]);
    const left = new Set(nodes.keys());
    while (left.size) {
      let u = -1;
      for (const i of left) if (u < 0 || best[i] < best[u]) u = i;
      if (best[u] === Infinity) break;
      left.delete(u);
      for (const [m, len] of links[u]) best[m] = Math.min(best[m], best[u] + len);
    }
    return (to) => {
      const road = nearestRoad(to.x, to.z);
      return road === start ? dist(from, to) : Math.min(...neighbours(road, to).map((m) => best[m] + dist(nodes[m], to)));
    };
  }

  return {
    roads,
    nodes,
    edges,
    nearestRoad,
    findPath: (from, to) => route(from, to).path,
    pathLength: (from, to) => route(from, to).length,
    measure,
    // Where to walk along the road `p` is nearest to when `p` itself is not in sight (a target in an alley or behind a
    // fence): the point on that road's centre line level with `p`. The road is open, so he gets as near as he can.
    roadPoint(p) {
      const r = nearestRoad(p.x, p.z);
      const clamp = (v: number) => Math.min(r.max, Math.max(r.min, v));
      return r.axis === "x" ? { x: clamp(p.x), z: r.centre } : { x: r.centre, z: clamp(p.z) };
    },
  };
}
