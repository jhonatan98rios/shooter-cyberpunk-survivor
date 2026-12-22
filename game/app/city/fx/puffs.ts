import * as THREE from "three";

// Low-poly puffs that rise, grow and shrink away: smoke, or flames when `glow` is set. One InstancedMesh, pooled:
// when all of them are in the air, new ones are skipped.

export type PuffStyle = {
  life: readonly [number, number]; // s, random between
  size: readonly [number, number]; // m, radius at the start and at its largest
  rise: readonly [number, number]; // m/s, random between
  drift: number; // m/s sideways, random up to
};

export type Puffs = {
  add: (at: THREE.Vector3, style: PuffStyle, color: THREE.Color) => void;
  update: (dt: number) => void;
  clear: () => void;
  dispose: () => void;
};

type Opts = {
  count: number;
  opacity: number;
  glow?: boolean; // shines by itself; else the lights of the street fall on it
};

const between = ([a, b]: readonly [number, number]) => a + (b - a) * Math.random();

export function createPuffs(world: THREE.Object3D, { count, opacity, glow = false }: Opts): Puffs {
  const geo = new THREE.IcosahedronGeometry(1, glow ? 0 : 1);
  const look = { transparent: true, opacity, depthWrite: false };
  const mat = glow ? new THREE.MeshBasicMaterial(look) : new THREE.MeshLambertMaterial({ ...look, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color()); // creates the colours now: the shader depends on them
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.raycast = () => {}; // not solid
  world.add(mesh);

  type Puff = { at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion; age: number; life: number; size: readonly [number, number]; color: THREE.Color };
  const live: Puff[] = [];
  const m = new THREE.Matrix4();
  const scale = new THREE.Vector3();

  return {
    add(at, style, color) {
      if (live.length >= count) return;
      const angle = Math.random() * Math.PI * 2;
      const side = Math.random() * style.drift;
      live.push({
        at: at.clone(),
        vel: new THREE.Vector3(Math.cos(angle) * side, between(style.rise), Math.sin(angle) * side),
        turn: new THREE.Quaternion().random(),
        age: 0,
        life: between(style.life),
        size: style.size,
        color: color.clone(),
      });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.age += dt;
        if (p.age >= p.life) live.splice(i, 1);
        else p.at.addScaledVector(p.vel, dt);
      }
      live.forEach((p, i) => {
        const k = p.age / p.life;
        const size = THREE.MathUtils.lerp(p.size[0], p.size[1], Math.sqrt(k)) * Math.min(1, (1 - k) * 2.5); // shrinks over its last 40%
        mesh.setMatrixAt(i, m.compose(p.at, p.turn, scale.setScalar(size)));
        mesh.setColorAt(i, p.color);
      });
      mesh.count = live.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    },
    clear() {
      live.length = 0;
      mesh.count = 0;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
