// Sound: made on the spot, except for the music, which is a file. One shared AudioContext for the whole game.
// Every call is a no-op if audio is unavailable: the game still works without it.

let ctx: AudioContext | null = null;

// Everything goes through one of two channels, whose volumes the player sets (hud/SettingsMenu.tsx).
type Volumes = { music: number; effects: number }; // 0 to 1, as the sliders show them
let volumes: Volumes = { music: 1, effects: 1 };
let channels: { music: GainNode; effects: GainNode } | null = null;

// Ears hear steps, not amounts: squared, the middle of a slider sounds like about half.
export const loudness = (volume: number) => volume * volume;

export function setVolumes(to: Volumes) {
  volumes = to;
  if (!ctx || !channels) return;
  for (const name of ["music", "effects"] as const) channels[name].gain.setTargetAtTime(loudness(to[name]), ctx.currentTime, 0.03);
}

function audio() {
  if (!ctx || !channels) {
    ctx = new AudioContext();
    channels = { music: ctx.createGain(), effects: ctx.createGain() };
    for (const name of ["music", "effects"] as const) {
      channels[name].gain.value = loudness(volumes[name]);
      channels[name].connect(ctx.destination);
    }
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ctx, channels };
}

// Plays one sound. `build` connects its sources to `out`; the helper sets the volume envelope
// (gain at the start, fading to silence after `duration` seconds). Sources must be started by `build`.
export function playSound(gain: number, duration: number, build: (audio: AudioContext, out: GainNode, t: number) => void) {
  try {
    const { ctx, channels } = audio();
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.connect(channels.effects);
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

// A sound that goes on: two seconds of white noise in a loop. `build` connects it to `out`. It starts with the first
// `hold`, and fades out by itself half a second after the last one.
export function loopNoise(build: (audio: AudioContext, src: AudioBufferSourceNode, out: GainNode) => void) {
  let src: AudioBufferSourceNode | null = null;
  let out: GainNode | null = null;
  let held = -Infinity;
  return {
    hold(gain: number) {
      try {
        const { ctx, channels } = audio();
        const t = ctx.currentTime;
        if (!src || !out) {
          out = ctx.createGain();
          out.gain.value = 0;
          out.connect(channels.effects);
          src = noiseSource(ctx, 2, Infinity);
          src.loop = true;
          build(ctx, src, out);
          src.start(t);
        }
        if (t - held < 0.1) return; // no need to say it every frame
        held = t;
        out.gain.cancelScheduledValues(t);
        out.gain.setTargetAtTime(gain, t, 0.4);
        out.gain.setTargetAtTime(0, t + 0.5, 0.15);
      } catch {
        // no audio available
      }
    },
    stop() {
      try {
        src?.stop();
      } catch {
        // it never started
      }
      out?.disconnect();
      src = out = null;
    },
  };
}

// A sound file that goes round and round, played while it downloads. Nothing is downloaded before the first `play`.
export function loopFile(url: string) {
  let file: HTMLAudioElement | null = null;
  let out: GainNode | null = null;
  let on = false;
  let asked = false; // to start: the answer takes a moment
  let broken = false; // it cannot be played: do not ask again
  let level = 0;
  const onHidden = () => {
    if (document.hidden) file?.pause(); // no frame comes to say so. The next `play` takes it up again
  };
  return {
    on: () => on,
    // Every frame it should be heard.
    play(gain: number) {
      on = true;
      if (broken || document.hidden) return;
      if (volumes.music === 0) return file?.pause(); // not even downloaded
      try {
        const { ctx, channels } = audio();
        if (!file || !out) {
          file = new Audio(url);
          file.loop = true;
          out = ctx.createGain(); // not the volume of the file: iOS ignores that one
          out.gain.value = 0;
          ctx.createMediaElementSource(file).connect(out).connect(channels.music);
          document.addEventListener("visibilitychange", onHidden);
        }
        if (file.paused && !asked) {
          asked = true;
          file.play().catch((err: DOMException) => {
            broken = err.name === "NotSupportedError"; // else he has yet to touch the page, or it was paused at once
          }).finally(() => {
            asked = false;
          });
        }
        if (gain === level) return;
        level = gain;
        out.gain.setTargetAtTime(gain, ctx.currentTime, 0.4);
      } catch {
        broken = true; // no audio available
      }
    },
    pause() {
      on = false;
      file?.pause();
    },
    dispose() {
      on = false;
      document.removeEventListener("visibilitychange", onHidden);
      file?.pause();
      file?.removeAttribute("src"); // and no more of it is downloaded
      file?.load();
      out?.disconnect();
      file = out = null;
    },
  };
}

export function closeAudio() {
  void ctx?.close();
  ctx = channels = null;
}
