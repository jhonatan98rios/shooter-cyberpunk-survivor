import { noiseSource, playSound } from "../core/audio";
import type { ShotSound } from "./types";

// Weapon sounds, synthesised (see core/audio.ts). A shot is a noise burst through a closing low-pass
// plus a falling thump, shaped by the weapon's `sound`; the clicks are short square beeps.

const BLAST: ShotSound = { gain: 1, length: 1.1, bright: 1600, thump: 60 };
export const playBlast = () => playShot(BLAST);

export function playShot({ gain, length, bright, thump }: ShotSound) {
  playSound(gain, length, (a, out, t) => {
    const src = noiseSource(a, length, length * 0.18);
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(bright, t);
    lp.frequency.exponentialRampToValueAtTime(bright * 0.12, t + length * 0.8);
    src.connect(lp).connect(out);
    const o = a.createOscillator();
    o.frequency.setValueAtTime(thump, t);
    o.frequency.exponentialRampToValueAtTime(thump * 0.25, t + length * 0.5);
    o.connect(out);
    src.start(t);
    o.start(t);
    o.stop(t + length);
  });
}

export function playClick(dry = false) {
  playSound(0.06, 0.04, (a, out, t) => {
    const o = a.createOscillator();
    o.type = "square";
    o.frequency.value = dry ? 900 : 1500;
    o.connect(out);
    o.start(t);
    o.stop(t + 0.05);
  });
}
