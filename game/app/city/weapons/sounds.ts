import { noiseSource, playSound } from "../core/audio";

// Pistol sounds, synthesised (see core/audio.ts). The shot is a noise burst through a closing
// low-pass plus a falling thump; the clicks are short square beeps.

export type PistolSound = "shot" | "click" | "dry";

export function playPistolSound(kind: PistolSound) {
  if (kind === "shot") {
    playSound(0.5, 0.25, (a, out, t) => {
      const src = noiseSource(a, 0.25, 0.045);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(5000, t);
      lp.frequency.exponentialRampToValueAtTime(600, t + 0.2);
      src.connect(lp).connect(out);
      const o = a.createOscillator();
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      o.connect(out);
      src.start(t);
      o.start(t);
      o.stop(t + 0.25);
    });
  } else {
    playSound(0.06, 0.04, (a, out, t) => {
      const o = a.createOscillator();
      o.type = "square";
      o.frequency.value = kind === "dry" ? 900 : 1500;
      o.connect(out);
      o.start(t);
      o.stop(t + 0.05);
    });
  }
}
