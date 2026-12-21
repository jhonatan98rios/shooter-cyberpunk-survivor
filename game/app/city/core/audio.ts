// Synthesised sound, no audio files. One shared AudioContext for the whole game.
// Every call is a no-op if audio is unavailable: the game still works without it.

let ctx: AudioContext | null = null;

// Plays one sound. `build` connects its sources to `out`; the helper sets the volume envelope
// (gain at the start, fading to silence after `duration` seconds). Sources must be started by `build`.
export function playSound(gain: number, duration: number, build: (audio: AudioContext, out: GainNode, t: number) => void) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.connect(ctx.destination);
    out.gain.setValueAtTime(gain, t);
    out.gain.exponentialRampToValueAtTime(0.001, t + duration);
    build(ctx, out, t);
  } catch {
    // no audio available
  }
}

// White noise that fades out exponentially (`tau` is the decay time constant, s).
export function noiseSource(audio: AudioContext, duration: number, tau: number): AudioBufferSourceNode {
  const len = Math.floor(audio.sampleRate * duration);
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * tau));
  const src = audio.createBufferSource();
  src.buffer = buf;
  return src;
}

export function closeAudio() {
  void ctx?.close();
  ctx = null;
}
