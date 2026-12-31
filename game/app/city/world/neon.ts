import * as THREE from "three";
import type { Quality } from "../config/quality";
import { LIGHT_POOLS, NEON_GLOW } from "../config/world";
import { groundAt } from "../core/ground";
import { mulberry32 } from "../core/math";

// Neon and lamp light for every map (each places its own: maps/). Everything glows through bloom: colours are pushed above 1.0 and drawn
// with a basic material, so only these surfaces cross the bloom threshold.

export const NEON = [0xff2a8a, 0x2ad4ff, 0x8a4dff, 0xff7a2a, 0x2aff9a, 0xff3355];

export type Glow = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry?: number; color: number; gain?: number };
export type NeonPoint = { x: number; y: number; z: number; color: number; lot: number; off?: boolean }; // lot: whose sign it is, in the map's lots, -1: nobody's. off: that building is gone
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
export type LampHead = { x: number; y: number; z: number; level?: number }; // level: share of its light it gives now, 1 unless it is faulty (world/lamps.ts)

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
  let nearLamps: LampHead[] = [];

  return {
    lights: [...spots, ...points],
    update(dt: number, focus: THREE.Vector3) {
      if (SPOTS + POINTS === 0) return;
      acc += dt;
      nearLamps.forEach((l, i) => (spots[i].intensity = SPOT_I * (l.level ?? 1)));
      if (acc < LIGHT_POOLS.refresh) return;
      acc = 0;
      const d2 = (a: { x: number; z: number }) => (a.x - focus.x) ** 2 + (a.z - focus.z) ** 2;
      nearLamps = [...lamps].sort((a, b) => d2(a) - d2(b)).slice(0, SPOTS);
      spots.forEach((s, i) => {
        const l = nearLamps[i];
        if (!l) {
          s.intensity = 0;
          return;
        }
        s.position.set(l.x, l.y, l.z);
        s.target.position.set(l.x, groundAt(l.x, l.z), l.z);
        s.intensity = SPOT_I * (l.level ?? 1);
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
