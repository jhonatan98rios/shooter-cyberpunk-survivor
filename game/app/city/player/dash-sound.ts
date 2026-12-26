import { noiseSource, playSound } from "../core/audio";

// A short rush of air with an electric edge.
export function playDash() {
  playSound(0.3, 0.32, (a, out, t) => {
    const air = noiseSource(a, 0.32, 0.12);
    const band = a.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(2400, t);
    band.frequency.exponentialRampToValueAtTime(350, t + 0.3);
    air.connect(band).connect(out);
    air.start(t);
    const o = a.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.22);
    const low = a.createGain();
    low.gain.value = 0.25;
    o.connect(low).connect(out);
    o.start(t);
    o.stop(t + 0.25);
  });
}
