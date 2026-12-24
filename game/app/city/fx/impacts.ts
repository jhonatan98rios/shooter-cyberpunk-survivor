import * as THREE from "three";
import { rand, randIn } from "../core/math";
import type { WarmItem } from "../core/three-utils";

// What a bullet leaves where it lands: a bullet hole (pooled ring of flat discs) and a burst of
// sparks (one Points object, a fixed pool of particles with a little gravity).

export type ImpactStyle = {
  decals: { count: number; radius: number; opacity: number };
  sparks: {
    count: number; // pool size
    perHit: number;
    size: number; // m
    color: readonly [number, number, number]; // above 1.0 so it blooms
    speed: readonly [number, number]; // m/s along the surface normal
    spread: number; // m/s sideways
    lift: readonly [number, number]; // m/s upward
    life: readonly [number, number]; // s
    gravity: number; // m/s²
  };
};

export type Impacts = {
  addDecal: (point: THREE.Vector3, normal: THREE.Vector3) => void;
  addSparks: (point: THREE.Vector3, normal: THREE.Vector3) => void;
  clearDecals: (gone: (at: THREE.Vector3) => boolean) => void; // the ones where this is true
  update: (dt: number) => void;
  prewarm: () => WarmItem; // a bullet hole that shares the real material (the sparks are in the world from the start)
  dispose: () => void;
};

export function createImpacts(world: THREE.Object3D, style: ImpactStyle): Impacts {
  const D = style.decals;
  const S = style.sparks;

  const decalGeo = new THREE.CircleGeometry(D.radius, 10);
  const decalMat = new THREE.MeshBasicMaterial({ color: 0x050508, transparent: true, opacity: D.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const decals: THREE.Mesh[] = [];
  let decalNext = 0;
  const forward = new THREE.Vector3(0, 0, 1);

  const sparkGeo = new THREE.BufferGeometry();
  const sparkPos = new Float32Array(S.count * 3).fill(-9999);
  const sparkVel = new Float32Array(S.count * 3);
  const sparkLife = new Float32Array(S.count);
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: new THREE.Color(...S.color), size: S.size, sizeAttenuation: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  world.add(sparks);
  let sparkNext = 0;

  return {
    addDecal(p, n) {
      let d = decals[decalNext];
      if (!d) {
        d = new THREE.Mesh(decalGeo, decalMat);
        world.add(d);
        decals[decalNext] = d;
      }
      decalNext = (decalNext + 1) % D.count;
      d.position.copy(p).addScaledVector(n, 0.012);
      d.quaternion.setFromUnitVectors(forward, n);
      d.rotateZ(rand(0, Math.PI));
    },
    clearDecals(gone) {
      for (const d of decals) if (gone(d.position)) d.position.y = -1000; // back in use when its turn comes
    },
    addSparks(p, n) {
      for (let i = 0; i < S.perHit; i++) {
        const k = sparkNext++ % S.count;
        sparkPos[k * 3] = p.x;
        sparkPos[k * 3 + 1] = p.y;
        sparkPos[k * 3 + 2] = p.z;
        const s = randIn(S.speed);
        sparkVel[k * 3] = n.x * s + rand(-S.spread, S.spread);
        sparkVel[k * 3 + 1] = n.y * s + randIn(S.lift);
        sparkVel[k * 3 + 2] = n.z * s + rand(-S.spread, S.spread);
        sparkLife[k] = randIn(S.life);
      }
    },
    update(dt) {
      let any = false;
      for (let i = 0; i < S.count; i++) {
        if (sparkLife[i] <= 0) continue;
        any = true;
        sparkLife[i] -= dt;
        if (sparkLife[i] <= 0) {
          sparkPos[i * 3 + 1] = -9999;
          continue;
        }
        sparkVel[i * 3 + 1] -= S.gravity * dt;
        sparkPos[i * 3] += sparkVel[i * 3] * dt;
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
      }
      if (any) sparkGeo.attributes.position.needsUpdate = true;
    },
    prewarm: () => ({ object: new THREE.Mesh(decalGeo, decalMat) }),
    dispose() {
      decals.forEach((d) => d.removeFromParent());
      sparks.removeFromParent();
      decalGeo.dispose();
      decalMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    },
  };
}
