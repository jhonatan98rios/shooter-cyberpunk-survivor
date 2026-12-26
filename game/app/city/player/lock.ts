import { PLAYER } from "../config/player";
import { angleDiff } from "../core/math";

// The falcon eyes turn his view onto an enemy: who is meant, how the view gets there, and when it is ready again.
// Pure: optics.ts knows the enemies and what hides them. Numbers: PLAYER.eyes in config/player.ts.

export type P3 = { x: number; y: number; z: number };
export type View = { yaw: number; pitch: number }; // rad, as the camera has them: 0 looks towards -Z, up is positive

export function viewTo(from: P3, to: P3): View {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

// The ones within reach and close to the crosshair, the closest to it first. dir: unit vector he looks along.
// points: the places on each that he could aim at; the best one counts.
export function byAim<T extends { points: readonly P3[]; range: number }>(from: P3, dir: P3, targets: readonly T[], angle: number): T[] {
  const cosOf = ({ points, range }: T) =>
    Math.max(
      -1,
      ...points.map((p) => {
        const [x, y, z] = [p.x - from.x, p.y - from.y, p.z - from.z];
        const d = Math.hypot(x, y, z);
        return d === 0 || d > range ? -1 : (x * dir.x + y * dir.y + z * dir.z) / d;
      }),
    );
  return targets
    .map((t) => ({ t, cos: cosOf(t) }))
    .filter(({ cos }) => cos >= Math.cos(angle))
    .sort((a, b) => b.cos - a.cos)
    .map(({ t }) => t);
}

export type Lock = {
  start: () => boolean; // false while it is not ready
  turn: (dt: number, view: View, to: View) => View; // his view after this frame; `to` may move. The last one is exactly `to`
  update: (dt: number) => void; // charges it, every frame
  active: () => boolean;
  charge: () => number; // 0..1: 1 is ready
  stop: () => void; // lets go; it still has to charge
  reset: () => void; // ready at once (a new run)
};

export function createLock(): Lock {
  const { time, cooldown } = PLAYER.eyes;
  let since = Infinity; // s since the start
  let left = 0; // s of the turn
  return {
    start() {
      if (left > 0 || since < cooldown) return false;
      since = 0;
      left = time;
      return true;
    },
    turn(dt, view, to) {
      if (left <= 0) return view;
      const share = Math.min(1, dt / left);
      left = share === 1 ? 0 : left - dt;
      return { yaw: view.yaw + angleDiff(view.yaw, to.yaw) * share, pitch: view.pitch + (to.pitch - view.pitch) * share };
    },
    update(dt) {
      since += dt;
    },
    active: () => left > 0,
    charge: () => Math.min(1, since / cooldown),
    stop() {
      left = 0;
    },
    reset() {
      left = 0;
      since = Infinity;
    },
  };
}
