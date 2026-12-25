import * as THREE from "three";
import type { HitWorld } from "../core/hits";
import { hitNormal, type WarmItem } from "../core/three-utils";
import type { Explosion, Explosions } from "./explosions";

// Missiles and grenades: a glowing slug that flies until it touches something, then explodes (explosions.ts).
// Slugs are pooled.

export type Projectile = {
  speed: number; // m/s
  gravity: number; // m/s², 0 flies straight
  size: number; // m, thickness of the slug
  explosion: Explosion;
};

export type Rockets = {
  launch: (from: THREE.Vector3, dir: THREE.Vector3, type: Projectile, damage: number) => void; // damage: instead of the explosion's own
  update: (dt: number) => void;
  clear: () => void; // removes what is in the air
  prewarm: () => WarmItem[];
  dispose: () => void;
};

const MAX_LIFE = 6; // s

export function createRockets(world: THREE.Object3D, hits: HitWorld, explosions: Explosions): Rockets {
  const geo = new THREE.BoxGeometry(1, 1, 3);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.6), fog: false });
  type Slug = { mesh: THREE.Mesh; vel: THREE.Vector3; type: Projectile; damage: number; life: number };
  const live: Slug[] = [];
  const pool: THREE.Mesh[] = [];

  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const look = new THREE.Vector3();

  const remove = (i: number) => {
    live[i].mesh.removeFromParent();
    pool.push(live[i].mesh);
    live.splice(i, 1);
  };

  return {
    launch(from, direction, type, damage) {
      const mesh = pool.pop() ?? new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(type.size);
      mesh.position.copy(from);
      mesh.lookAt(look.copy(from).add(direction));
      world.add(mesh);
      live.push({ mesh, vel: direction.clone().multiplyScalar(type.speed), type, damage, life: MAX_LIFE });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        s.life -= dt;
        s.vel.y -= s.type.gravity * dt;
        const step = s.vel.length() * dt;
        ray.set(s.mesh.position, dir.copy(s.vel).normalize());
        ray.far = step;
        const hit = ray.intersectObjects(hits.all, true)[0];
        if (!hit) {
          s.mesh.position.addScaledVector(dir, step);
          s.mesh.lookAt(look.copy(s.mesh.position).add(dir));
          if (s.life <= 0) remove(i);
          continue;
        }
        remove(i);
        const glow = s.mesh.position.copy(hit.point).addScaledVector(dir, -0.3); // out of the wall
        explosions.explode(hit.point, { ...s.type.explosion, damage: s.damage }, glow, hitNormal(hit, look), hit.object);
      }
    },
    clear() {
      for (let i = live.length - 1; i >= 0; i--) remove(i);
    },
    prewarm: () => [{ object: new THREE.Mesh(geo, mat) }],
    dispose() {
      live.forEach((s) => s.mesh.removeFromParent());
      geo.dispose();
      mat.dispose();
    },
  };
}
