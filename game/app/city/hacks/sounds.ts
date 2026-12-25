import { playSound } from "../core/audio";

// Sounds of the hacks, synthesised: short square beeps (see core/audio.ts).

const TUNES = {
  load: [660, 880],
  done: [880, 1320, 1760],
  lost: [440, 220],
  refused: [180],
  blink: [1500],
} as const;

const BEEP = 0.055; // s

export function playHack(what: keyof typeof TUNES) {
  const tune = TUNES[what];
  playSound(0.07, BEEP * tune.length + 0.12, (a, out, t) => {
    const o = a.createOscillator();
    o.type = "square";
    tune.forEach((hz, i) => o.frequency.setValueAtTime(hz, t + i * BEEP));
    o.connect(out);
    o.start(t);
    o.stop(t + BEEP * tune.length);
  });
}
