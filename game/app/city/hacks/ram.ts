import { RAM } from "../config/hacks";

// The RAM of the player. It is not a fuel: a hack occupies its RAM while it loads, for as many seconds, and then it
// is free again. Several load at the same time when they fit. Pure, so it is unit tested.

export type Job = { target: object; ram: number };
export type Load<J extends Job> = { job: J; share: number; left: number }; // share: loaded, 0..1; left: s

export type Ram<J extends Job> = {
  start: (job: J) => boolean; // false without enough free RAM, or when this target has one loading
  update: (dt: number, valid: (job: J) => boolean) => { done: J[]; lost: J[] }; // done: these take effect now. lost: cancelled, their target is gone
  loads: () => Load<J>[]; // the oldest first
  has: (target: object) => boolean;
  free: () => number;
  total: () => number;
  speed: () => number; // RAM per second
  reset: (total?: number, speed?: number) => void; // nothing loading; with this much RAM from now on
};

export function createRam<J extends Job>(): Ram<J> {
  let total: number = RAM.start;
  let speed: number = RAM.speed;
  let loads: { job: J; loaded: number }[] = []; // loaded: RAM
  const free = () => loads.reduce((n, l) => n - l.job.ram, total);
  const has = (target: object) => loads.some((l) => l.job.target === target);
  return {
    start(job) {
      if (job.ram > free() || has(job.target)) return false;
      loads.push({ job, loaded: 0 });
      return true;
    },
    update(dt, valid) {
      const done: J[] = [];
      const lost: J[] = [];
      loads = loads.filter((l) => {
        if (!valid(l.job)) lost.push(l.job);
        else if ((l.loaded += dt * speed) >= l.job.ram - 1e-9) done.push(l.job);
        else return true;
        return false;
      });
      return { done, lost };
    },
    loads: () => loads.map(({ job, loaded }) => ({ job, share: loaded / job.ram, left: (job.ram - loaded) / speed })),
    has,
    free,
    total: () => total,
    speed: () => speed,
    reset(ram = RAM.start, rate = RAM.speed) {
      total = ram;
      speed = rate;
      loads = [];
    },
  };
}
