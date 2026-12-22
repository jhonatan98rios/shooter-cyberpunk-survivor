// Frame time bookkeeping for the fps monitor (hud/PerfMonitor.tsx). The game reports every frame; the
// monitor samples twice a second and gets the averages since its last sample.

export type PerfSample = {
  fps: number;
  frameMs: number; // average time from one frame to the next
  worstMs: number; // the slowest frame since the last sample: stutters
  cpuMs: number; // average time in our own code. Near frameMs: the CPU is the limit. Far below: the GPU is
};

export type Perf = { frame: (frameMs: number, cpuMs: number) => void; sample: () => PerfSample };

export function createPerf(): Perf {
  let n = 0;
  let total = 0;
  let cpu = 0;
  let worst = 0;
  return {
    frame(frameMs, cpuMs) {
      n++;
      total += frameMs;
      cpu += cpuMs;
      worst = Math.max(worst, frameMs);
    },
    sample() {
      const s = { fps: total > 0 ? (n * 1000) / total : 0, frameMs: n ? total / n : 0, worstMs: worst, cpuMs: n ? cpu / n : 0 };
      n = total = cpu = worst = 0;
      return s;
    },
  };
}
