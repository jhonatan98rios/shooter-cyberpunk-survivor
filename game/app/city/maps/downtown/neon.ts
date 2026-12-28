import * as THREE from "three";
import { KERB_H, LIGHT_POOLS } from "../../config/world";
import { mulberry32 } from "../../core/math";
import { glowBoxes, NEON, type Glow, type LedRun, type NeonPoint } from "../../world/neon";
import { AVENUES, AV2_Z, AV_HALF, BENDS, BUILD_LINE, CROSS_HALF, LOTS, MEDIAN_HALF, SIDE_X, avenueSpans, bendPieces } from "./plan";

// Coloured bounce lights per building, plus LED underglow along the median and kerbs.
export function buildNeon(): { group: THREE.Group; points: NeonPoint[]; leds: LedRun[] } {
  const group = new THREE.Group();
  const items: Glow[] = [];
  const points: NeonPoint[] = [];
  const leds: LedRun[] = [];
  const rnd = mulberry32(20771);
  const pick = () => NEON[Math.floor(rnd() * NEON.length)];

  // No geometry on the buildings: generic floating strips looked wrong. Only coloured bounce lights
  // remain, at the shopfront and sign height of each lot. Real LEDs go into the 3D models later.
  LOTS.forEach((lot, li) => {
    const alongX = lot.side === "N" || lot.side === "S";
    const out = lot.side === "N" ? 1 : lot.side === "S" ? -1 : lot.side === "E" ? -1 : 1;
    const pnt = (a: number, y: number, o: number, color: number) =>
      points.push({ x: alongX ? a : lot.line + out * o, y, z: alongX ? lot.line + out * o : a, color, lot: li });
    const a1 = pick();
    let b1 = pick();
    if (b1 === a1) b1 = NEON[(NEON.indexOf(a1) + 2) % NEON.length];
    // Far enough out that the inverse-square falloff does not burn a white hot spot into the facade
    // (at 2 m a 130-intensity point light blew the wall out and fed the bloom): the sidewalk is 5-6 m wide.
    pnt(lot.c, 3.4, LIGHT_POOLS.neonOffset, a1);
    pnt(lot.c + (rnd() - 0.5) * lot.w * 0.6, 8 + rnd() * 6, LIGHT_POOLS.neonOffset, b1);
  });

  // LED underglow along both sides of each median, in runs of alternating colour; none near a junction
  const runLen = 24;
  let n = 0;
  for (const a of AVENUES) {
    for (const [x0, x1] of avenueSpans(a.z, "any", CROSS_HALF + 12)) {
      for (let x = x0; x < x1 - 1; x += runLen, n++) {
        const len = Math.min(runLen, x1 - x);
        const color = n % 2 ? NEON[1] : NEON[0];
        leds.push({ x: x + len / 2, z: a.z, color });
        for (const s of [-1, 1]) {
          items.push({ x: x + len / 2, y: KERB_H + 0.04, z: a.z + s * (MEDIAN_HALF + 0.08), sx: len - 1, sy: 0.08, sz: 0.1, color, gain: 2.6 });
        }
      }
    }
  }
  // LED line along the avenue kerbs, in 40 m runs
  n = 0;
  for (const a of AVENUES) {
    for (const [x0, x1] of avenueSpans(a.z, "any", 30)) {
      for (let x = x0; x < x1 - 1; x += 40, n++) {
        const len = Math.min(40, x1 - x);
        const color = n % 3 === 0 ? NEON[2] : NEON[1];
        for (const s of [-1, 1]) {
          items.push({ x: x + len / 2, y: KERB_H + 0.03, z: a.z + s * (AV_HALF + 0.06), sx: len - 1, sy: 0.06, sz: 0.1, color, gain: 2.2 });
        }
      }
    }
  }

  // both lines carry on around the ring: the bends in one colour each, the side avenues in runs as above
  const side = AV2_Z - 2 * BUILD_LINE;
  const lines = [
    { off: MEDIAN_HALF + 0.08, y: KERB_H + 0.04, sy: 0.08, run: side / 5, gain: 2.6, colors: [NEON[0], NEON[1]] },
    { off: AV_HALF + 0.06, y: KERB_H + 0.03, sy: 0.06, run: side / 3, gain: 2.2, colors: [NEON[2], NEON[1], NEON[1]] },
  ];
  for (const l of lines) {
    for (const s of [-1, 1]) {
      BENDS.forEach((b, i) => {
        for (const p of bendPieces(b, BUILD_LINE + s * l.off, 1.5)) items.push({ ...p, y: l.y, sx: p.len, sy: l.sy, sz: 0.1, color: l.colors[i % 2], gain: l.gain });
      });
      for (const xc of [-SIDE_X, SIDE_X]) {
        for (let k = 0; k * l.run < side - 1; k++) {
          items.push({ x: xc + s * l.off, y: l.y, z: BUILD_LINE + (k + 0.5) * l.run, sx: 0.1, sy: l.sy, sz: l.run - 1, color: l.colors[k % l.colors.length], gain: l.gain });
        }
      }
    }
  }

  for (const x of [-SIDE_X, SIDE_X]) {
    for (let k = 0; k < 5; k++) leds.push({ x, z: BUILD_LINE + (k + 0.5) * (side / 5), color: NEON[k % 2] }); // the runs of the first line above
  }

  group.add(glowBoxes(items, new THREE.BoxGeometry(1, 1, 1)));
  return { group, points, leds };
}
