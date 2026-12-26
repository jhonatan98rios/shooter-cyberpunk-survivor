import { PLAYER } from "../config/player";

// The pull of the grapple hook: how far he goes each frame, when he is there, and when the cable lets go. Pure: hook.ts
// says what it holds on to, movement.ts moves him. Numbers: PLAYER.hook in config/player.ts.

export type P3 = { x: number; y: number; z: number };

export type Grapple = {
  start: () => boolean; // false while it is not ready
  // from: his feet. to: where they have to get, which may move. by: m to move now. Null: the cable let go, on time or because something is in the way
  pull: (dt: number, from: P3, to: P3) => { by: P3; there: boolean } | null;
  update: (dt: number) => void; // charges it, every frame
  active: () => boolean;
  charge: () => number; // 0..1: 1 is ready
  stop: () => void; // lets go; it still has to charge
  reset: () => void; // ready at once (a new run)
};

export function createGrapple(): Grapple {
  const { speed, climb, time, stuck, cooldown } = PLAYER.hook;
  let since = Infinity; // s since the start
  let active = false;
  let pulled = 0; // s
  let stuckT = 0; // s without getting closer
  let last = Infinity; // m to go, a frame ago
  return {
    start() {
      if (active || since < cooldown) return false;
      since = pulled = stuckT = 0;
      last = Infinity;
      active = true;
      return true;
    },
    pull(dt, from, to) {
      if (!active) return null;
      const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
      const flat = Math.hypot(d.x, d.z);
      const left = Math.hypot(flat, d.y);
      pulled += dt;
      stuckT = last - left < speed * dt * 0.2 ? stuckT + dt : 0;
      last = left;
      if (pulled > time || stuckT > stuck) {
        active = false;
        return null;
      }
      const step = speed * dt;
      if (left <= step) {
        active = false;
        return { by: d, there: true };
      }
      // up or down sooner than along the straight line: over the bonnet of the car he is pulled to
      const rise = Math.max(climb * dt, (Math.abs(d.y) / left) * step);
      const along = flat > 0 ? Math.min(1, step / flat) : 0;
      return { by: { x: d.x * along, y: Math.sign(d.y) * Math.min(Math.abs(d.y), rise), z: d.z * along }, there: false };
    },
    update(dt) {
      since += dt;
    },
    active: () => active,
    charge: () => Math.min(1, since / cooldown),
    stop() {
      active = false;
    },
    reset() {
      active = false;
      since = Infinity;
    },
  };
}
