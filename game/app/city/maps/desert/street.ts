import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rect } from "../../core/collision";
import { mulberry32, rand } from "../../core/math";
import { glowBoxes } from "../../world/neon";
import type { LampHead } from "../../world/neon";
import type { Street } from "../types";
import { POST, POSTS, type P3 } from "./line";
import { dunes, FIRES, GROUPS } from "./plan";
import { createRiders } from "./riders";
import { buildSkyline } from "./skyline";
import { buildTerrain } from "./terrain";

// Everything of the desert that is no ruin: the sand, the city far away, the line around it, and the camps of the
// Urubus with their fires and the few old street lamps they keep alight.

const STEEL = 0x3a302c;
const RUST = 0x6b3a24;
const CLOTH = [0x5b4636, 0x4a3f3a, 0x6a4a34];
const BARREL = { radius: 0.32, height: 0.95 };
const LAMP = { height: 6.2, arm: 1.6 };
const FIRE = 0xff8a30;

export const ROADSIDE: LampHead[] = GROUPS.filter((g) => g.fires.length).map((g, i) => {
  const [f] = g.fires;
  const x = g.x + f.x + (i % 2 ? 7 : -7);
  const z = g.z + f.z + 4;
  return { x, y: dunes(x, z) + LAMP.height - 0.15, z };
});

export function buildStreet({ lampGlow }: { lampGlow: number }): Street {
  const group = new THREE.Group();
  const rng = mulberry32(8080);
  const pieces: THREE.BufferGeometry[] = [];
  const poles: Rect[] = [];
  const add = (g: THREE.BufferGeometry, color: number, matrix: THREE.Matrix4) => {
    const plain = g.index ? g.toNonIndexed() : g;
    plain.deleteAttribute("uv");
    plain.applyMatrix4(matrix);
    const c = new THREE.Color(color);
    plain.setAttribute("color", new THREE.BufferAttribute(new Float32Array(plain.getAttribute("position").count * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    pieces.push(plain);
  };
  const up = new THREE.Vector3(0, 1, 0);
  // A bar from one place to another.
  const bar = (a: P3, b: P3, thick: number, color: number) => {
    const from = new THREE.Vector3(a.x, a.y, a.z);
    const way = new THREE.Vector3(b.x, b.y, b.z).sub(from);
    const long = way.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(up, way.clone().divideScalar(long));
    add(new THREE.BoxGeometry(thick, long, thick), color, new THREE.Matrix4().compose(from.addScaledVector(way, 0.5), turn, new THREE.Vector3(1, 1, 1)));
  };
  const post = (x: number, z: number, r = 0.15) => poles.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });

  // ---- The line ----
  const tops = POSTS.map((p) => ({ x: p.x + rand(-0.35, 0.35, rng), y: p.y + POST.height * rand(0.9, 1.05, rng), z: p.z + rand(-0.35, 0.35, rng) }));
  POSTS.forEach((p, i) => {
    const next = (i + 1) % POSTS.length;
    bar({ ...p, y: p.y - 1 }, tops[i], 0.18, STEEL);
    for (const at of [0.96, 0.55]) {
      const end = (k: number) => ({ x: POSTS[k].x + (tops[k].x - POSTS[k].x) * at, y: POSTS[k].y + (tops[k].y - POSTS[k].y) * at, z: POSTS[k].z + (tops[k].z - POSTS[k].z) * at });
      const [a, b] = [end(i), end(next)];
      const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
      const middle = { x, y: Math.max(dunes(x, z) + 0.2, (a.y + b.y) / 2 - 0.7), z }; // it hangs, down to the sand where a dune grew over it
      bar(a, middle, 0.035, STEEL);
      bar(middle, b, 0.035, STEEL);
    }
  });
  const beacons = tops.filter((_, i) => i % 2 === 0).map((t) => ({ x: t.x, y: t.y + 0.12, z: t.z, sx: 0.24, sy: 0.24, sz: 0.24, color: 0xff2a18, gain: 3 }));

  // ---- The camps ----
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const { x, z } of FIRES) {
    const y = dunes(x, z);
    add(new THREE.CylinderGeometry(BARREL.radius, BARREL.radius, BARREL.height, 10, 1, true), RUST, new THREE.Matrix4().makeTranslation(x, y + BARREL.height / 2 - 0.05, z));
    post(x, z, BARREL.radius);
    // a cloth over three sticks, its back to the wind
    const side = rng() < 0.5 ? -1 : 1;
    const at = (dx: number, dy: number, dz: number): P3 => ({ x: x + dx * side, y: dunes(x + dx * side, z + dz) + dy, z: z + dz });
    const [a, b, c, d] = [at(2.2, 2.1, -1.4), at(5.4, 2, -1.6), at(2, 0.05, -4.6), at(5.8, 0.05, -4.4)];
    for (const p of [a, b]) {
      bar({ ...p, y: dunes(p.x, p.z) - 0.3 }, { ...p, y: p.y + 0.1 }, 0.07, RUST);
      post(p.x, p.z, 0.08);
    }
    const middle = { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 - 0.25, z: (a.z + d.z) / 2 };
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute("position", new THREE.Float32BufferAttribute([a, b, middle, b, d, middle, d, c, middle, c, a, middle].flatMap((p) => [p.x, p.y, p.z]), 3));
    cloth.computeVertexNormals();
    cloth.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(24), 2));
    add(cloth, CLOTH[Math.floor(rng() * CLOTH.length)], new THREE.Matrix4());
    // crates to sit on
    for (let i = 0; i < 3; i++) {
      const turn = rand(0, 6.28, rng);
      const [cx, cz] = [x + Math.sin(turn) * 1.9, z + Math.cos(turn) * 1.9];
      const size = rand(0.4, 0.6, rng);
      add(box.clone(), i ? RUST : STEEL, new THREE.Matrix4().compose(new THREE.Vector3(cx, dunes(cx, cz) + size * 0.4, cz), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(size * 1.3, size, size)));
    }
  }
  for (const { x, y, z } of ROADSIDE) {
    const foot = { x: x + LAMP.arm, y: y - LAMP.height, z };
    const top = { x: x + LAMP.arm * 0.8, y: y + 0.15, z };
    bar(foot, top, 0.14, STEEL);
    bar(top, { x, y: y + 0.12, z }, 0.1, STEEL);
    post(foot.x, foot.z);
  }
  const heads = ROADSIDE.map((l) => ({ x: l.x, y: l.y, z: l.z, sx: 0.55, sy: 0.1, sz: 0.25, color: 0xffb36b, gain: 2.2 }));

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide });
  const built = new THREE.Mesh(mergeGeometries(pieces), material);
  built.castShadow = built.receiveShadow = true;
  built.raycast = () => {}; // cables and sticks: no bullet needs them
  const lights = glowBoxes([...beacons, ...heads], box);
  lights.raycast = () => {};

  // ---- Fires ---- three tongues each, that never stand still
  const TONGUES = 3;
  const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(FIRE).multiplyScalar(1.9), toneMapped: false }), FIRES.length * TONGUES);
  flames.frustumCulled = false;
  flames.raycast = () => {};
  const m = new THREE.Matrix4();
  const lean = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const feet = FIRES.map((f) => dunes(f.x, f.z) + BARREL.height - 0.25);

  // Painted light on the sand, on the tiers without a real one next to it.
  const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), glowMaterial(lampGlow), FIRES.length + ROADSIDE.length);
  [...FIRES.map((f) => ({ ...f, r: 5.5 })), ...ROADSIDE.map((l) => ({ ...l, r: 6.5 }))].forEach(({ x, z, r }, i) => {
    const slope = new THREE.Vector3(dunes(x - 2, z) - dunes(x + 2, z), 4, dunes(x, z - 2) - dunes(x, z + 2)).normalize();
    pool.setMatrixAt(i, m.compose(new THREE.Vector3(x, dunes(x, z) + 0.12, z), lean.setFromUnitVectors(up, slope), new THREE.Vector3(r, 1, r)));
  });
  pool.frustumCulled = false;
  pool.raycast = () => {};

  const terrain = buildTerrain();
  const skyline = buildSkyline();
  const riders = createRiders();
  group.add(terrain, skyline.group, riders.group, built, lights, flames, pool);
  return {
    group,
    lampHeads: ROADSIDE,
    poles,
    load: riders.load,
    update(t) {
      skyline.update(t);
      riders.update(t);
      FIRES.forEach((f, i) => {
        for (let k = 0; k < TONGUES; k++) {
          const wave = Math.sin(t * (7 + k * 2.3) + i * 2.1 + k * 4) * 0.5 + Math.sin(t * 13.7 + k * 9 + i) * 0.25;
          const turn = k * 2.1 + i;
          lean.setFromEuler(euler.set(0.22 + wave * 0.12, turn, 0));
          flames.setMatrixAt(i * TONGUES + k, m.compose(new THREE.Vector3(f.x + Math.sin(turn) * 0.1, feet[i], f.z + Math.cos(turn) * 0.1), lean, new THREE.Vector3(1.1, 0.75 + wave * 0.3, 1.1)));
        }
      });
      flames.instanceMatrix.needsUpdate = true;
      return false;
    },
  };
}

function glowMaterial(strength: number): THREE.Material {
  const PX = 64;
  const data = new Uint8Array(PX * PX * 4);
  for (let j = 0; j < PX; j++) {
    for (let i = 0; i < PX; i++) {
      const d = Math.hypot(i - PX / 2 + 0.5, j - PX / 2 + 0.5) / (PX / 2);
      const v = Math.max(0, 1 - d) ** 2 * 255;
      data.set([v, v, v, 255], (j * PX + i) * 4);
    }
  }
  const map = new THREE.DataTexture(data, PX, PX);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map, color: new THREE.Color(FIRE).multiplyScalar(0.1 * strength), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
}
