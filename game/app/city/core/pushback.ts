import { resolveCircle, type Rect } from "./collision";

// A shove: throws a person across the ground, fast at first and then slower, stopped by walls. Whoever can be shoved
// owns one, whatever shoves him (a car, a blast) calls `add`, and his update calls `step`. Pure: no scene access.

const DECAY = 3; // 1/s: a shove of v m/s carries him v / DECAY metres
const MIN_SPEED = 0.15; // m/s: slower than this he has stopped
const STEP = 0.3; // m between two wall checks: a strong shove must not jump over a fence

export class Pushback {
  private vx = 0; // m/s
  private vz = 0;

  get active() {
    return this.vx !== 0 || this.vz !== 0;
  }

  // m/s, on top of what is left of an earlier one.
  add(vx: number, vz: number) {
    this.vx += vx;
    this.vz += vz;
  }

  stop() {
    this.vx = this.vz = 0;
  }

  // Moves p, a circle of radius r. reach: as in resolveCircle.
  step(p: { x: number; z: number }, r: number, rects: Rect[], dt: number, reach?: number) {
    if (!this.active) return;
    const left = Math.exp(-DECAY * dt);
    const t = (1 - left) / DECAY; // s at the current speed that cover the same ground
    const n = Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * t) / STEP));
    for (let i = 0; i < n; i++) {
      p.x += (this.vx * t) / n;
      p.z += (this.vz * t) / n;
      resolveCircle(p, r, rects, reach);
    }
    this.vx *= left;
    this.vz *= left;
    if (Math.hypot(this.vx, this.vz) < MIN_SPEED) this.stop();
  }
}
