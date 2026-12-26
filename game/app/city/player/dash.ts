import { DASH_FX, PLAYER } from "../config/player";

// The dash implant: a short burst the way he looks, during which nothing hurts him. Pure: movement.ts moves him by
// what `update` gives. Numbers: PLAYER.dash in config/player.ts.

export type Dash = {
  start: (yaw: number) => boolean; // rad, the way he looks. False while it is not ready
  update: (dt: number) => { x: number; z: number } | null; // m to move now; null when he is not dashing
  active: () => boolean;
  charge: () => number; // 0..1: 1 is ready
  rush: () => number; // 0..1: how much the picture shows it; fades out after the end
  stop: () => void; // ends it here; it still has to charge
  reset: () => void; // ready at once (a new run)
};

export function createDash(): Dash {
  const { distance, time, cooldown } = PLAYER.dash;
  let since = Infinity; // s since the start
  let left = 0; // s of movement
  let dir = { x: 0, z: 0 };
  return {
    start(yaw) {
      if (since < cooldown) return false;
      since = 0;
      left = time;
      dir = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
      return true;
    },
    update(dt) {
      since += dt;
      if (left <= 0) return null;
      const t = Math.min(dt, left); // the same distance at any frame rate
      left -= t;
      if (left < 1e-6) left = 0;
      const m = (distance * t) / time;
      return { x: dir.x * m, z: dir.z * m };
    },
    active: () => left > 0,
    charge: () => Math.min(1, since / cooldown),
    rush: () => Math.max(0, Math.min(1, since / DASH_FX.rise, 1 - (since - time) / DASH_FX.fade)),
    stop() {
      left = 0;
    },
    reset() {
      since = Infinity;
      left = 0;
    },
  };
}
