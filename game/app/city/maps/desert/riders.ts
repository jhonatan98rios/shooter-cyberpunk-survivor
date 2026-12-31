import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { simplifyMaterials } from "../../core/simple-materials";
import { HALF } from "./dunes";
import { dunes } from "./plan";

// The Urubus, seen from inside the line: two packs that circle around the desert out there, headlights over the dunes. Only
// to be looked at: nobody reaches them, bullets go through them and they hurt nobody. Models: art/desert/ride.py.

const MODELS = ["desert/urubu_01", "desert/urubu_02"];
const MIDDLE = -0.41; // m: the model stands on its rider, here the middle between the wheels counts
const OUT = 55; // m outside the line
const CORNER = 120; // m, radius of the bends
const SPEED = 19; // m/s
const AXLES = 1.4; // m between them
const LEAN = Math.atan(SPEED ** 2 / (9.8 * CORNER)); // into a bend
// m behind the first of the pack, m to the side
const PACK = [[0, 0], [7, 3.5], [11, -3]] as const;
const LIGHT = { front: { y: 0.98, z: 0.67, size: 0.13, color: 0xfff0c8 }, back: { y: 0.87, z: -0.96, size: 0.07, color: 0xff1a10 } };

const X = HALF.x + OUT - CORNER;
const Z = HALF.z + OUT - CORNER;
const BEND = (CORNER * Math.PI) / 2;
const SIDES = [2 * X, 2 * Z, 2 * X, 2 * Z];
export const ROUND = SIDES.reduce((a, b) => a + b + BEND, 0); // m once around

// The place s m along the way around, side m to the right of it. yaw: as THREE turns a model that looks along +Z.
export function onLoop(s: number, side = 0): { x: number; z: number; yaw: number; bend: boolean } {
  let left = ((s % ROUND) + ROUND) % ROUND;
  for (let i = 0; i < 4; i++) {
    const yaw = Math.PI / 2 - (i * Math.PI) / 2; // +X, +Z, -X, -Z
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    const [rx, rz] = [-dz, dx]; // to the right
    const from = [[-X, -Z - CORNER], [X + CORNER, -Z], [X, Z + CORNER], [-X - CORNER, Z]][i];
    if (left < SIDES[i]) return { x: from[0] + dx * left + rx * side, z: from[1] + dz * left + rz * side, yaw, bend: false };
    left -= SIDES[i];
    if (left < BEND) {
      const turn = left / CORNER;
      const r = CORNER - side; // the middle of the bend is on the right
      const [mx, mz] = [from[0] + dx * SIDES[i] + rx * CORNER, from[1] + dz * SIDES[i] + rz * CORNER];
      return { x: mx - rx * Math.cos(turn) * r + dx * Math.sin(turn) * r, z: mz - rz * Math.cos(turn) * r + dz * Math.sin(turn) * r, yaw: yaw - turn, bend: true };
    }
    left -= BEND;
  }
  return onLoop(0, side);
}

export function createRiders() {
  const group = new THREE.Group();
  const riders = [0, ROUND * 0.53].flatMap((start, p) => PACK.map(([behind, side], i) => ({ at: start - behind, side, model: (p + i) % MODELS.length })));
  const bodies: { mesh: THREE.InstancedMesh; model: number }[] = [];
  const quiet = (m: THREE.InstancedMesh) => {
    m.frustumCulled = false;
    m.raycast = () => {};
    group.add(m);
    return m;
  };
  // no fog on the lights: one sees them long before the bikes
  const lamp = ({ size, color }: { size: number; color: number }, gain: number) =>
    quiet(new THREE.InstancedMesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), toneMapped: false, fog: false }), riders.length));
  const front = lamp(LIGHT.front, 3);
  const back = lamp(LIGHT.back, 2);

  const m = new THREE.Matrix4();
  const part = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const one = new THREE.Vector3(1, 1, 1);
  const counts = MODELS.map((_, k) => riders.filter((r) => r.model === k).length);

  return {
    group,
    async load(loader: GLTFLoader, simple: boolean) {
      await Promise.all(
        MODELS.map(async (file, model) => {
          const { scene } = await loader.loadAsync(`/3D/${file}.glb`);
          if (simple) simplifyMaterials(scene);
          scene.updateMatrixWorld(true);
          scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.applyMatrix4(o.matrixWorld).translate(0, 0, MIDDLE);
            bodies.push({ mesh: quiet(new THREE.InstancedMesh(o.geometry, o.material, counts[model])), model });
          });
        }),
      );
    },
    update(t: number) {
      const next = MODELS.map(() => 0);
      riders.forEach((r, i) => {
        const { x, z, yaw, bend } = onLoop(r.at + t * SPEED, r.side + Math.sin(t * 0.4 + i * 2) * 0.8);
        const [dx, dz] = [(Math.sin(yaw) * AXLES) / 2, (Math.cos(yaw) * AXLES) / 2];
        const [ahead, behind] = [dunes(x + dx, z + dz), dunes(x - dx, z - dz)];
        turn.setFromEuler(euler.set(-Math.atan2(ahead - behind, AXLES), yaw, bend ? LEAN : Math.sin(t * 0.9 + i) * 0.04));
        m.compose(place.set(x, (ahead + behind) / 2, z), turn, one);
        for (const [mesh, l] of [[front, LIGHT.front], [back, LIGHT.back]] as const) mesh.setMatrixAt(i, part.makeTranslation(0, l.y, l.z).premultiply(m));
        const slot = next[r.model]++;
        for (const b of bodies) if (b.model === r.model) b.mesh.setMatrixAt(slot, m);
      });
      for (const mesh of [front, back, ...bodies.map((b) => b.mesh)]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
