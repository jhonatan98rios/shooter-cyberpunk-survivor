import * as THREE from "three";
import { DUST as D, type DustTrail } from "../config/dust";
import { groundAt } from "../core/ground";
import { rand, randIn } from "../core/math";
import type { WarmItem } from "../core/three-utils";
import { createSmoke } from "./smoke";

// The sand that feet, wheels and tracks throw up, and the wind takes away. Flat cards, one draw call (fx/smoke.ts).

type P = { x: number; z: number };

export type Dust = {
  // Somebody is here now. who: tells one trail from the other
  trail: (who: object, at: P, kind: DustTrail) => void;
  burst: (at: P, size: number, clouds: number, speed: number) => void; // a ring of clouds. m, how many, m/s
  update: (dt: number, camera: THREE.Camera) => void; // after all of them
  clear: () => void;
  prewarm: () => WarmItem;
  dispose: () => void;
};

const JUMP = 6; // m in one frame: it did not walk there

export function createDust(world: THREE.Object3D, simple: boolean): Dust {
  const smoke = createSmoke(world, { count: D.cards[simple ? "simple" : "full"], fog: true, tint: D.tint });
  type Trail = { x: number; z: number; owed: number; time: number };
  let trails = new WeakMap<object, Trail>();
  let time = 0; // s
  const eye = new THREE.Vector3();
  const at = new THREE.Vector3();
  const vel = new THREE.Vector3();

  function cloud(x: number, z: number, size: number, vx: number, vz: number, life: number, opacity: number) {
    at.set(x, groundAt(x, z) + size * 0.35, z);
    vel.set(vx, rand(0.3, 0.9) * Math.min(1.6, size), vz + D.wind);
    smoke.add({ at, vel, drag: 0.9, size: [size * 0.3, size * rand(0.8, 1.2)], life, shade: rand(0.75, 1.1), opacity });
  }

  return {
    trail(who, p, kind) {
      const t = trails.get(who);
      if (!t) return void trails.set(who, { x: p.x, z: p.z, owed: 0, time });
      const [dx, dz] = [p.x - t.x, p.z - t.z];
      const way = Math.hypot(dx, dz);
      const dt = time - t.time;
      Object.assign(t, { x: p.x, z: p.z, time });
      if (dt <= 0 || way > JUMP || way / dt < kind.from || Math.hypot(p.x - eye.x, p.z - eye.z) > D.far) return;
      const push = kind.follow / dt;
      for (t.owed += way / kind.every; t.owed >= 1; t.owed--) {
        const k = Math.random();
        const side = kind.size * 0.3;
        cloud(p.x - dx * k + rand(-side, side), p.z - dz * k + rand(-side, side), kind.size, dx * push + rand(-0.4, 0.4), dz * push + rand(-0.4, 0.4), randIn(kind.life), kind.opacity);
      }
    },
    burst(p, size, clouds, speed) {
      for (let i = 0; i < clouds; i++) {
        const a = ((i + Math.random() * 0.6) / clouds) * Math.PI * 2;
        cloud(p.x + Math.sin(a) * size * 0.4, p.z + Math.cos(a) * size * 0.4, size, Math.sin(a) * speed, Math.cos(a) * speed, rand(0.9, 1.7), 0.5);
      }
    },
    update(dt, camera) {
      time += dt;
      camera.getWorldPosition(eye);
      smoke.update(dt, camera);
    },
    clear() {
      trails = new WeakMap();
      smoke.clear();
    },
    prewarm: smoke.prewarm,
    dispose: smoke.dispose,
  };
}
