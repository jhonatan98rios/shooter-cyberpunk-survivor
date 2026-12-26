import * as THREE from "three";
import { HOOK_FX as F } from "../config/player";
import { noiseSource, playSound } from "../core/audio";
import type { WarmItem } from "../core/three-utils";

// The grapple hook, seen and heard: a ring on what it would take, the cable from his left hand, and its sounds.

export type HookFx = {
  mark: (at: THREE.Vector3 | null, camera: THREE.Camera) => void; // null: nothing in reach
  cable: (to: THREE.Vector3 | null, camera: THREE.Camera) => void; // null: none
  prewarm: () => WarmItem[];
  dispose: () => void;
};

export function createHookFx(world: THREE.Object3D): HookFx {
  const color = new THREE.Color(...F.color);
  const common = { color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
  const ringMat = new THREE.MeshBasicMaterial({ ...common, opacity: 0.85, depthTest: false, side: THREE.DoubleSide });
  const ropeMat = new THREE.MeshBasicMaterial({ ...common, opacity: 0.9 });
  const ringGeo = new THREE.RingGeometry(0.8, 1, 4); // a diamond, not to be taken for the ring of a hack
  const ropeGeo = new THREE.BoxGeometry(F.width, F.width, 1).translate(0, 0, 0.5); // from its start towards +Z
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const rope = new THREE.Mesh(ropeGeo, ropeMat);
  for (const m of [ring, rope]) {
    m.visible = m.frustumCulled = false;
    m.raycast = () => {}; // not solid
    world.add(m);
  }
  return {
    mark(at, camera) {
      ring.visible = !!at;
      if (!at) return;
      ring.position.copy(at);
      ring.quaternion.copy(camera.quaternion);
      ring.scale.setScalar(F.mark * at.distanceTo(camera.position)); // the same size on the screen near and far
    },
    cable(to, camera) {
      rope.visible = !!to;
      if (!to) return;
      camera.updateMatrixWorld();
      rope.position.set(...F.hand).applyMatrix4(camera.matrixWorld);
      rope.lookAt(to);
      rope.scale.z = rope.position.distanceTo(to);
    },
    prewarm: () => [{ object: new THREE.Mesh(ringGeo, ringMat) }, { object: new THREE.Mesh(ropeGeo, ropeMat) }],
    dispose() {
      ring.removeFromParent();
      rope.removeFromParent();
      for (const o of [ringGeo, ropeGeo, ringMat, ropeMat]) o.dispose();
    },
  };
}

// throw: the cable flies out. hit: his feet, on somebody or on metal. none: nothing to hold on to, or not ready.
export function playHook(what: "throw" | "hit" | "none") {
  if (what === "none") {
    playSound(0.08, 0.06, (a, out, t) => {
      const o = a.createOscillator();
      o.type = "square";
      o.frequency.value = 150;
      o.connect(out);
      o.start(t);
      o.stop(t + 0.05);
    });
    return;
  }
  const hit = what === "hit";
  playSound(hit ? 0.45 : 0.22, hit ? 0.22 : 0.4, (a, out, t) => {
    const o = a.createOscillator();
    o.type = hit ? "sine" : "sawtooth";
    o.frequency.setValueAtTime(hit ? 150 : 240, t);
    o.frequency.exponentialRampToValueAtTime(hit ? 40 : 1100, t + (hit ? 0.16 : 0.3));
    const level = a.createGain();
    level.gain.value = hit ? 1 : 0.3;
    o.connect(level).connect(out);
    o.start(t);
    o.stop(t + 0.4);
    const air = noiseSource(a, 0.3, hit ? 0.03 : 0.1);
    air.connect(out);
    air.start(t);
  });
}
