import * as THREE from "three";
import type { HitResult, HitWorld } from "../core/hits";
import { glowTexture } from "../core/textures";
import { hitNormal, type WarmItem } from "../core/three-utils";

// Missiles and grenades: a glowing slug that flies until it touches something, then a blast that hurts
// every creature around. Slugs and explosions are pooled.

export type Blast = {
  speed: number; // m/s
  gravity: number; // m/s², 0 flies straight
  radius: number; // m
  size: number; // m, thickness of the slug
};

export type ExplosionStyle = { count: number; time: number; color: readonly [number, number, number] };

export type Rockets = {
  launch: (from: THREE.Vector3, dir: THREE.Vector3, blast: Blast, damage: number) => void;
  explode: (at: THREE.Vector3, radius: number, damage: number) => void; // a blast with no missile, up in the open
  update: (dt: number) => void;
  clear: () => void; // removes what is in the air
  prewarm: () => WarmItem[];
  dispose: () => void;
};

const MAX_LIFE = 6; // s

export function createRockets(world: THREE.Object3D, hits: HitWorld, style: ExplosionStyle, onBlast: (at: THREE.Vector3, normal: THREE.Vector3, results: HitResult[]) => void): Rockets {
  const geo = new THREE.BoxGeometry(1, 1, 3);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.6), fog: false });
  type Slug = { mesh: THREE.Mesh; vel: THREE.Vector3; blast: Blast; damage: number; life: number };
  const live: Slug[] = [];
  const pool: THREE.Mesh[] = [];

  const glow = glowTexture();
  const glowMat = () => new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(...style.color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const booms = Array.from({ length: style.count }, () => {
    const sprite = new THREE.Sprite(glowMat());
    sprite.visible = false;
    world.add(sprite);
    return { sprite, t: 0, radius: 1 };
  });
  let boomNext = 0;

  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const look = new THREE.Vector3();

  // glow: where the light is seen, `at`: where the damage is measured from
  const boom = (glow: THREE.Vector3, at: THREE.Vector3, normal: THREE.Vector3, radius: number, damage: number) => {
    const b = booms[boomNext++ % booms.length];
    b.t = style.time;
    b.radius = radius;
    b.sprite.position.copy(glow);
    onBlast(b.sprite.position, normal, hits.blast(at, radius, damage));
  };

  const remove = (i: number) => {
    live[i].mesh.removeFromParent();
    pool.push(live[i].mesh);
    live.splice(i, 1);
  };

  return {
    launch(from, direction, blast, damage) {
      const mesh = pool.pop() ?? new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(blast.size);
      mesh.position.copy(from);
      mesh.lookAt(look.copy(from).add(direction));
      world.add(mesh);
      live.push({ mesh, vel: direction.clone().multiplyScalar(blast.speed), blast, damage, life: MAX_LIFE });
    },
    explode: (at, radius, damage) => boom(at, at, look.set(0, 1, 0), radius, damage),
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        s.life -= dt;
        s.vel.y -= s.blast.gravity * dt;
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
        boom(glow, hit.point, hitNormal(hit, look), s.blast.radius, s.damage);
      }
      for (const b of booms) {
        if (b.t <= 0) continue;
        b.t -= dt;
        const k = Math.max(0, b.t / style.time); // 1 at the start, 0 at the end
        b.sprite.visible = k > 0;
        b.sprite.scale.setScalar(b.radius * (2 - 1.4 * k * k));
        b.sprite.material.opacity = k;
      }
    },
    clear() {
      for (let i = live.length - 1; i >= 0; i--) remove(i);
    },
    prewarm: () => {
      const m = glowMat();
      return [{ object: new THREE.Mesh(geo, mat) }, { object: new THREE.Sprite(m), release: () => m.dispose() }];
    },
    dispose() {
      live.forEach((s) => s.mesh.removeFromParent());
      booms.forEach((b) => {
        b.sprite.removeFromParent();
        b.sprite.material.dispose();
      });
      glow.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
