import * as THREE from "three";
import { JUMP_FX as F } from "../config/player";
import { noiseSource, playSound } from "../core/audio";
import { createPuffs } from "../fx/puffs";

// The super jump, seen and heard: a burst of cyan sparks and a whoosh as he takes off, sparks under his feet on the way up, and a
// thud with a ring of sparks where he lands.

export type JumpFx = {
  takeOff: (feet: THREE.Vector3) => void;
  update: (dt: number, feet: THREE.Vector3 | null) => void; // feet: only while he rises
  land: (feet: THREE.Vector3, speed: number) => void; // m/s
  clear: () => void;
  dispose: () => void;
};

export function createJumpFx(world: THREE.Object3D): JumpFx {
  const color = new THREE.Color(...F.color);
  const sparks = createPuffs(world, { count: 60, opacity: 0.85, glow: true });
  let trailT = 0;
  const burst = (at: THREE.Vector3, count: number) => {
    for (let i = 0; i < count; i++) sparks.add(at, F.burst, color);
  };
  return {
    takeOff(feet) {
      burst(feet, F.count);
      playSound(0.16, 0.45, (a, out, t) => {
        const o = a.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(90, t);
        o.frequency.exponentialRampToValueAtTime(520, t + 0.3);
        const lp = a.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 900;
        o.connect(lp).connect(out);
        o.start(t);
        o.stop(t + 0.45);
        const air = noiseSource(a, 0.4, 0.12);
        air.connect(out);
        air.start(t);
      });
    },
    update(dt, feet) {
      sparks.update(dt);
      if (!feet || (trailT -= dt) > 0) return;
      trailT = F.trailEvery;
      sparks.add(feet, F.trail, color);
    },
    land(feet, speed) {
      const hard = Math.min(1, speed / F.fullSpeed);
      burst(feet, Math.round(F.count * hard));
      playSound(0.35 * hard, 0.2, (a, out, t) => {
        const o = a.createOscillator();
        o.frequency.setValueAtTime(110, t);
        o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
        o.connect(out);
        o.start(t);
        o.stop(t + 0.2);
        const grit = noiseSource(a, 0.12, 0.03);
        grit.connect(out);
        grit.start(t);
      });
    },
    clear: sparks.clear,
    dispose: sparks.dispose,
  };
}
