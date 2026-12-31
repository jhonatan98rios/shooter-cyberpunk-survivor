import { RENDER } from "../config/render";
import { loopNoise, noiseSource, playSound } from "../core/audio";
import type { Flash } from "./storm";

// Sounds of the storm, made from noise like all the others. Volumes in config/render.ts (RENDER.storm.sound).

const S = RENDER.storm.sound;

// Muffled: it comes from inside the clouds. The further away, the duller, softer and longer.
export function playThunder({ far }: Flash) {
  const length = 3.5 + far * 2;
  playSound(S.thunder * (1 - far * 0.55), length, (a, out, t) => {
    const src = noiseSource(a, length, length / 2);
    const dull = a.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.setValueAtTime(380 - far * 190, t);
    dull.frequency.exponentialRampToValueAtTime(60, t + length);
    // rolls: a few swells, each weaker than the last
    const roll = a.createGain();
    roll.gain.setValueAtTime(0, t);
    let at = t;
    for (let i = 0; i < 5; i++) {
      const peak = (0.6 + Math.random() * 0.4) * 0.85 ** i;
      at += i === 0 ? 0.08 + far * 0.35 : 0.2 + Math.random() * 0.3;
      roll.gain.linearRampToValueAtTime(peak, at);
      at += 0.25 + Math.random() * 0.3;
      roll.gain.linearRampToValueAtTime(peak * 0.35, at);
    }
    src.connect(dull).connect(roll).connect(out);
    src.start(t);
  });
}

// The rain itself: a steady hush. Call `play` every frame it should be heard; it dies away by itself when the calls
// stop, so a pause, the menu or a hidden tab silences it.
export function createRainSound() {
  const loop = loopNoise((a, src, out) => {
    const low = a.createBiquadFilter();
    low.type = "highpass";
    low.frequency.value = 500;
    const high = a.createBiquadFilter();
    high.type = "lowpass";
    high.frequency.value = 3800;
    src.connect(low).connect(high).connect(out);
  });
  return { play: () => loop.hold(S.rain), dispose: loop.stop };
}

// Wind over open ground: lower than the rain, and it comes and goes.
export function createWindSound() {
  const loop = loopNoise((a, src, out) => {
    const band = a.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 420;
    band.Q.value = 0.8;
    const gust = a.createGain();
    gust.gain.value = 0.65;
    // two slow waves that never meet the same way: no gust sounds like the last one
    for (const [rate, pitch, loud] of [[0.11, 160, 0.22], [0.037, 90, 0.12]]) {
      const wave = a.createOscillator();
      wave.frequency.value = rate;
      for (const [to, by] of [[band.frequency, pitch], [gust.gain, loud]] as const) {
        const depth = a.createGain();
        depth.gain.value = by;
        wave.connect(depth).connect(to);
      }
      wave.start();
      src.addEventListener("ended", () => wave.stop());
    }
    src.connect(band).connect(gust).connect(out);
  });
  return { play: () => loop.hold(S.wind), dispose: loop.stop };
}
