import * as THREE from "three";
import { AVENUES, AV2_Z, AV_HALF, BENDS, BUILD_LINE, CROSS_HALF, KERB_H, LOTS, MEDIAN_HALF, SIDE_X, avenueSpans, bendPieces } from "./plan";
import type { Quality } from "./config/quality";
import { LIGHT_POOLS, NEON_GLOW } from "./config/world";
import { mulberry32 } from "./core/math";

// Neon and LED dressing. Everything glows through bloom: colours are pushed above 1.0 and drawn
// with a basic material, so only these surfaces cross the bloom threshold.

export const NEON = [0xff2a8a, 0x2ad4ff, 0x8a4dff, 0xff7a2a, 0x2aff9a, 0xff3355];

export type Glow = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry?: number; color: number; gain?: number };
export type NeonPoint = { x: number; y: number; z: number; color: number; lot: number; off?: boolean }; // lot: whose sign it is, in LOTS. off: that building is gone
export type LedRun = { x: number; z: number; color: number }; // middle of one stretch of the median's LED line

// One InstancedMesh of glowing boxes. gain > 1 pushes the colour into bloom range.
export function glowBoxes(items: Glow[], geo: THREE.BufferGeometry): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    Math.max(items.length, 1),
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  items.forEach((b, i) => {
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.ry ?? 0), new THREE.Vector3(b.sx, b.sy, b.sz));
    mesh.setMatrixAt(i, m);
    col.set(b.color).multiplyScalar((b.gain ?? 3) * NEON_GLOW); // NEON_GLOW: one knob for all neon
    mesh.setColorAt(i, col);
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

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

// A tiny room of coloured light panels, baked to an environment map: gives wet asphalt and glass a
// coloured sheen and lights buildings with a neon-tinted fill (cheap stand-in for indirect light).
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0b0a18, side: THREE.BackSide })));
  const rnd = mulberry32(7);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const y = (rnd() - 0.25) * 30;
    const r = 40 + rnd() * 6;
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(6 + rnd() * 10, 3 + rnd() * 14, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(NEON[i % NEON.length]).multiplyScalar(3 + rnd() * 3), toneMapped: false }),
    );
    panel.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return tex;
}

// ---- Pooled real lights ----------------------------------------------------------------------
// Forward rendering cannot afford one light per lamp. A small fixed pool of real lights follows the
// viewer and is handed to the nearest lamps / neon signs. Unused lights stay in the scene at zero
// intensity, so the shader never recompiles.
export type LampHead = { x: number; y: number; z: number };

export function createLightPools(scene: THREE.Scene, lamps: LampHead[], neon: NeonPoint[], quality: Quality) {
  const SPOTS = quality.lightSpots;
  const POINTS = quality.lightPoints;
  const spots: THREE.SpotLight[] = [];
  for (let i = 0; i < SPOTS; i++) {
    const s = new THREE.SpotLight(0xffb36b, 0, LIGHT_POOLS.spotRange, 1.05, 1, 2);
    s.castShadow = false;
    scene.add(s, s.target);
    spots.push(s);
  }
  const points: THREE.PointLight[] = [];
  for (let i = 0; i < POINTS; i++) {
    const p = new THREE.PointLight(0xffffff, 0, LIGHT_POOLS.pointRange, 2);
    scene.add(p);
    points.push(p);
  }
  const SPOT_I = LIGHT_POOLS.spotIntensity;
  const POINT_I = LIGHT_POOLS.pointIntensity;
  let acc = 1;

  return {
    lights: [...spots, ...points],
    update(dt: number, focus: THREE.Vector3) {
      if (SPOTS + POINTS === 0) return;
      acc += dt;
      if (acc < LIGHT_POOLS.refresh) return;
      acc = 0;
      const d2 = (a: { x: number; z: number }) => (a.x - focus.x) ** 2 + (a.z - focus.z) ** 2;
      const nearLamps = [...lamps].sort((a, b) => d2(a) - d2(b)).slice(0, SPOTS);
      spots.forEach((s, i) => {
        const l = nearLamps[i];
        if (!l) {
          s.intensity = 0;
          return;
        }
        s.position.set(l.x, l.y, l.z);
        s.target.position.set(l.x, 0, l.z);
        s.intensity = SPOT_I;
      });
      const nearNeon = neon.filter((n) => !n.off).sort((a, b) => d2(a) - d2(b)).slice(0, POINTS);
      points.forEach((p, i) => {
        const n = nearNeon[i];
        if (!n) {
          p.intensity = 0;
          return;
        }
        p.position.set(n.x, n.y, n.z);
        p.color.set(n.color);
        p.intensity = POINT_I;
      });
    },
    dispose() {
      [...spots, ...points].forEach((l) => {
        scene.remove(l);
        if (l instanceof THREE.SpotLight) scene.remove(l.target);
        l.dispose();
      });
    },
  };
}
