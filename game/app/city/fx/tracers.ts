import * as THREE from "three";
import type { WarmItem } from "../core/three-utils";

// Bullet tracers: a thin glowing box that travels from the muzzle to the impact point. Boxes are
// pooled, so firing never allocates meshes after the first few shots.

export type TracerStyle = {
  width: number; // m
  color: THREE.Color; // above 1.0 so it blooms
  speed: number; // m/s
  length: number; // m
};

export type Tracers = {
  add: (from: THREE.Vector3, to: THREE.Vector3) => void;
  update: (dt: number) => void;
  prewarm: () => WarmItem; // a tracer box that shares the real material (see WarmItem)
  dispose: () => void;
};

export function createTracers(world: THREE.Object3D, style: TracerStyle): Tracers {
  const geo = new THREE.BoxGeometry(style.width, style.width, 1);
  const mat = new THREE.MeshBasicMaterial({ color: style.color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const live: { mesh: THREE.Mesh; start: THREE.Vector3; dir: THREE.Vector3; dist: number; t: number }[] = [];
  const pool: THREE.Mesh[] = [];
  const tmp = new THREE.Vector3();

  return {
    add(from, to) {
      const dir = to.clone().sub(from);
      const dist = dir.length();
      if (dist < 1) return;
      dir.divideScalar(dist);
      const mesh = pool.pop() ?? new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      world.add(mesh);
      live.push({ mesh, start: from.clone(), dir, dist, t: 0 });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const tr = live[i];
        tr.t += dt;
        const head = tr.t * style.speed;
        const tail = Math.max(0, head - style.length);
        if (tail >= tr.dist) {
          tr.mesh.removeFromParent();
          pool.push(tr.mesh);
          live.splice(i, 1);
          continue;
        }
        const b = Math.min(head, tr.dist);
        tr.mesh.scale.set(1, 1, Math.max(b - tail, 0.01));
        tr.mesh.position.copy(tr.start).addScaledVector(tr.dir, (tail + b) / 2);
        tr.mesh.lookAt(tmp.copy(tr.mesh.position).add(tr.dir));
      }
    },
    prewarm: () => ({ object: new THREE.Mesh(geo, mat) }),
    dispose() {
      live.forEach((t) => t.mesh.removeFromParent());
      live.length = 0;
      geo.dispose();
      mat.dispose();
    },
  };
}
