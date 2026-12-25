import * as THREE from "three";
import { HACK_FX } from "../config/hacks";
import type { WarmItem } from "../core/three-utils";
import { createPuffs } from "../fx/puffs";

// What shows that something is being hacked: a cyan ring that closes in on it while the hack loads, seen through
// everything, and cyan sparks around it while the hack works.

export type Mark = { at: THREE.Vector3; size: number; share: number }; // size: m, radius of the target; share: loaded, 0..1

export type HackFx = {
  marks: (marks: readonly Mark[], camera: THREE.Camera) => void; // every frame, all of them
  glitch: (at: THREE.Vector3, size: number, dt: number) => void; // every frame, for each target a hack works on
  blink: (at: THREE.Vector3) => void; // one flash over a car that will explode
  update: (dt: number) => void;
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

export function createHackFx(world: THREE.Object3D): HackFx {
  const { ring: R, glitch: G, blink: B } = HACK_FX;
  const red = new THREE.Color(...B.color);
  const color = new THREE.Color(...HACK_FX.color);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: R.opacity, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
  // four arcs, so that one sees it turn
  const arcs = [0, 1, 2, 3].map((i) => new THREE.RingGeometry(0.955, 1, 10, 1, (i * Math.PI) / 2, Math.PI / 3));
  const rings: THREE.Group[] = [];
  const makeRing = () => {
    const ring = new THREE.Group();
    for (const geo of arcs) {
      const arc = new THREE.Mesh(geo, mat);
      arc.raycast = () => {}; // not solid
      ring.add(arc);
    }
    return ring;
  };
  const sparks = createPuffs(world, { count: 80, opacity: 0.9, glow: true });
  const spot = new THREE.Vector3();
  let turn = 0;

  return {
    marks(marks, camera) {
      while (rings.length < marks.length) {
        const ring = makeRing();
        rings.push(ring);
        world.add(ring);
      }
      rings.forEach((ring, i) => {
        const m = marks[i];
        ring.visible = !!m;
        if (!m) return;
        ring.position.copy(m.at);
        ring.quaternion.copy(camera.quaternion);
        ring.rotateZ(turn);
        ring.scale.setScalar(m.size * THREE.MathUtils.lerp(R.from, R.to, m.share));
      });
    },
    glitch(at, size, dt) {
      if (Math.random() > G.rate * dt) return;
      const side = () => (Math.random() * 2 - 1) * size * 0.7;
      sparks.add(spot.set(at.x + side(), at.y + Math.random() * 0.8, at.z + side()), G, color);
    },
    blink(at) {
      sparks.add(spot.set(at.x, at.y + 0.7, at.z), B, red);
    },
    update(dt) {
      turn += R.turn * dt;
      sparks.update(dt);
    },
    clear() {
      for (const ring of rings) ring.visible = false;
      sparks.clear();
    },
    prewarm: () => [{ object: makeRing() }],
    dispose() {
      for (const ring of rings) ring.removeFromParent();
      arcs.forEach((g) => g.dispose());
      mat.dispose();
      sparks.dispose();
    },
  };
}
