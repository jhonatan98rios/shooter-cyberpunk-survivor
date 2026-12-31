import { PLAYER } from "../config/player";
import { groundAt } from "../core/ground";
import { hasLineOfSight, type Nav, type Point } from "./nav";
import { resolveCircle, type Rect } from "../core/collision";

// The way up to a target on a roof and over the roofs after him, for enemies who can jump as he does (EnemyType.leap).
// Every flat roof (core/collision.ts Rect.top) is a node; an edge is a gap narrow enough to jump. From the street a
// roof is climbed from an entry: a free spot in front of one of its walls. Roofs change when a house comes down, so
// their heights are read live. Pure: no scene access, so it is unit tested. Units: metres.

export type Leap = { to: Point; top: number; over?: number }; // where he comes down, and how high that is; over: m, the highest thing in between
export type Step = { goal: Point; leap: Leap | null }; // walk to `goal`; there, jump. No leap: he is on the right roof

type Entry = { roof: number; from: Point; to: Point };
type Field = { stamp: number; prey: Rect; cost: number[]; next: number[]; down: Map<number, boolean> }; // m to the target's roof, the next one on the way, and from which ones it is shorter to go down to the street first (found when asked)

const R = {
  gap: 5.6, // m: the widest he jumps
  edge: 0.6, // m inside the edge where he takes off
  land: 0.9, // m inside the edge where he comes down
  behind: 1.5, // the same behind a ledge: he comes down over it
  runUp: 2.2, // m in front of a wall
  shoulder: 0.3, // m to each side of a jump that must be clear of a ledge
  body: 0.5, // m, radius that must fit where he takes off
  detour: 0.6, // going down and up again somewhere else has to be this much shorter than staying up. A clear gain, or he would change his mind once he is down
  climb: 8, // m: what the jump up from the street counts as in that
  footing: 0.1, // m
  airTime: 1.6, // s: a target in the air between two roofs still counts as on the last one, for one jump
  lowest: 0.5, // m: a roof below this is only a step
};

export type Roofs = {
  any: boolean; // the map has some
  prey: () => Rect | null; // the roof the target is on
  watch: (target: Point & { y: number }, dt: number) => void; // once per frame. y: of his eyes
  under: (p: Point, feet: number, radius: number) => Rect | null; // the roof somebody stands on
  // The next step towards the target's roof for somebody with his feet this high who can jump `leap` m up; null when there is no way, or
  // the best one starts by going down to the street.
  step: (p: Point, feet: number, radius: number, leap: number) => Step | null;
  // The way down to the street from a roof with a ledge around it, which he cannot just walk off; null from any other.
  down: (p: Point, feet: number, radius: number) => Step | null;
};

const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (r: Rect): Point => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
const gapBetween = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

// Where to jump from a to b for somebody at p: straight across where they face each other, else from corner to corner.
export function hop(a: Rect, b: Rect, p: Point, land = R.land): { from: Point; to: Point } {
  const axis = (a0: number, a1: number, b0: number, b1: number, at: number): [number, number] => {
    if (b0 >= a1) return [a1 - R.edge, clamp(b0 + land, b0, b1)];
    if (b1 <= a0) return [a0 + R.edge, clamp(b1 - land, b0, b1)];
    const shared = clamp(at, Math.max(a0, b0) + R.edge, Math.min(a1, b1) - R.edge);
    return [shared, shared];
  };
  const [fx, tx] = axis(a.x0, a.x1, b.x0, b.x1, p.x);
  const [fz, tz] = axis(a.z0, a.z1, b.z0, b.z1, p.z);
  return { from: { x: fx, z: fz }, to: { x: tx, z: tz } };
}

export function createRoofs(rects: Rect[], nav: Nav): Roofs {
  const roofs = rects.filter((r) => r.top !== undefined && !r.ledge);
  const ledges = rects.filter((r) => r.ledge);
  const leapTo = (from: Point, to: Point, top: number): Leap => {
    const over = ledges.reduce((high, l) => (l.top! > high && !hasLineOfSight(from, to, [l], R.shoulder) ? l.top! : high), 0);
    return over ? { to, top, over } : { to, top };
  };
  const fenced = roofs.map((r) => ledges.some((l) => gapBetween(r, l) < 0.01));
  const near = roofs.map((a) => roofs.flatMap((b, j) => (a !== b && gapBetween(a, b) <= R.gap ? [j] : [])));
  const fields = new Map<number, Field>(); // by leap
  let prey: Rect | null = null;
  let target: Point = { x: 0, z: 0 };
  let airT = 0;

  const topOf = (r: Rect) => r.top!;
  const under = (p: Point, feet: number, radius: number): Rect | null => {
    let best: Rect | null = null;
    for (const r of roofs) {
      const top = topOf(r);
      if (top < groundAt(p.x, p.z) + R.lowest || top > feet + R.footing || (best && top <= topOf(best))) continue;
      const dx = p.x - Math.max(r.x0, Math.min(p.x, r.x1));
      const dz = p.z - Math.max(r.z0, Math.min(p.z, r.z1));
      if (dx * dx + dz * dz < radius * radius) best = r;
    }
    return best;
  };

  // Spots in front of the walls that can be walked to from the road.
  let entries: Entry[] | null = null;
  const findEntries = (): Entry[] => roofs.flatMap((r, roof) => {
    const spots: { from: Point; to: Point }[] = [];
    for (const k of [0.25, 0.5, 0.75]) {
      const x = r.x0 + (r.x1 - r.x0) * k;
      const z = r.z0 + (r.z1 - r.z0) * k;
      for (const s of [-1, 1]) {
        const ex = s < 0 ? r.x0 : r.x1;
        const ez = s < 0 ? r.z0 : r.z1;
        spots.push({ from: { x, z: ez + s * R.runUp }, to: { x, z: ez - s * R.land } }, { from: { x: ex + s * R.runUp, z }, to: { x: ex - s * R.land, z } });
      }
    }
    return spots
      .filter(({ from }) => !resolveCircle({ ...from }, R.body, rects) && hasLineOfSight(from, nav.roadPoint(from), rects, R.body))
      .map((spot) => ({ roof, ...spot }));
  });
  const usable = (leap: number) => (entries ??= findEntries()).filter((e) => topOf(roofs[e.roof]) - groundAt(e.from.x, e.from.z) <= leap);

  // From every roof to the target's: Dijkstra backwards from there. The same for everybody, so it is kept until he
  // changes roofs or a house comes down.
  const field = (leap: number, to: Rect): Field => {
    const stamp = roofs.reduce((sum, r, i) => sum + topOf(r) * (i + 1), 0);
    const known = fields.get(leap);
    if (known && known.prey === to && known.stamp === stamp) return known;
    const cost = roofs.map(() => Infinity);
    const next = roofs.map(() => -1);
    const open = new Set([roofs.indexOf(to)]);
    cost[roofs.indexOf(to)] = 0;
    while (open.size) {
      const at = [...open].reduce((a, b) => (cost[b] < cost[a] ? b : a));
      open.delete(at);
      for (const j of near[at]) {
        if (topOf(roofs[at]) - topOf(roofs[j]) > leap) continue; // too high to jump there from j
        const c = cost[at] + flat(middle(roofs[at]), middle(roofs[j]));
        if (c >= cost[j]) continue;
        cost[j] = c;
        next[j] = at;
        open.add(j);
      }
    }
    const made = { stamp, prey: to, cost, next, down: new Map() };
    fields.set(leap, made);
    return made;
  };

  // The best place to climb up for somebody at p; null if every way is longer than `under`.
  const entry = (p: Point, leap: number, f: Field, under: number): Entry | null => {
    let best: Entry | null = null;
    let walk: ((to: Point) => number) | null = null;
    for (const e of usable(leap)) {
      if (flat(p, e.from) + f.cost[e.roof] >= under) continue; // the road is never shorter
      const c = (walk ??= nav.measure(p))(e.from) + f.cost[e.roof];
      if (c >= under) continue;
      best = e;
      under = c;
    }
    return best;
  };

  return {
    any: roofs.length > 0,
    prey: () => prey,
    watch(at, dt) {
      target = { x: at.x, z: at.z };
      const now = under(at, at.y - 0.5, PLAYER.radius); // whatever roof is below his eyes, also while he is over it in the air
      airT = now ? 0 : airT + dt;
      if (now) prey = now;
      else if (at.y < groundAt(at.x, at.z) + PLAYER.eyeHeight + 0.3 || airT > R.airTime) prey = null;
    },
    under,
    step(p, feet, radius, leap) {
      if (!prey) return null;
      const on = under(p, feet, radius);
      if (on === prey) return { goal: { x: clamp(target.x, on.x0 + R.edge, on.x1 - R.edge), z: clamp(target.z, on.z0 + R.edge, on.z1 - R.edge) }, leap: null };
      const f = field(leap, prey);
      if (on) {
        const i = roofs.indexOf(on);
        if (!f.down.has(i)) f.down.set(i, !!entry(middle(on), leap, f, f.cost[i] * R.detour - R.climb));
        if (f.next[i] < 0 || f.down.get(i)) return null;
        const to = roofs[f.next[i]];
        const { from, to: spot } = hop(on, to, p, fenced[f.next[i]] ? R.behind : R.land);
        return { goal: from, leap: leapTo(from, spot, topOf(to)) };
      }
      const best = entry(p, leap, f, Infinity);
      return best && { goal: best.from, leap: leapTo(best.from, best.to, topOf(roofs[best.roof])) };
    },
    down(p, feet, radius) {
      const on = under(p, feet, radius);
      const i = on ? roofs.indexOf(on) : -1;
      if (!fenced[i] || topOf(on!) < feet - R.footing) return null;
      const ways = (entries ??= findEntries()).filter((e) => e.roof === i);
      if (!ways.length) return null;
      const best = ways.reduce((a, b) => (flat(p, b.to) < flat(p, a.to) ? b : a));
      return { goal: best.to, leap: leapTo(best.to, best.from, groundAt(best.from.x, best.from.z)) };
    },
  };
}
