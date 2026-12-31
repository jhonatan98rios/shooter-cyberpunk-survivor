import { PLAYER } from "../config/player";

// How high his feet are: the super jump, the fall, and standing on whatever is under him (a car). Pure: movement.ts
// says what is there. Numbers: PLAYER.jump in config/player.ts.

export type Jump = {
  start: () => boolean; // false in the air: there is no second jump
  update: (dt: number, floor: number, stick?: number) => number; // floor: m, what is under him. stick: m it may drop without him leaving it. Returns the speed he landed at (m/s), 0 if he did not
  feet: () => number; // m above the street
  reach: () => number; // m: he can get onto anything up to this height
  airborne: () => boolean;
  hold: (y: number, ground?: number) => void; // in the air at this height, not under the ground: something else moves him
  perch: () => void; // stands where he is held
  fling: (vy: number) => void; // m/s, up from where he is
  reset: (ground?: number) => void; // on the ground at once, this high
};

export function createJump(): Jump {
  const { height, gravity, step, airStep, stick: STICK } = PLAYER.jump;
  let y = 0;
  let vy = 0; // m/s, up
  let air = false;
  return {
    start() {
      if (air) return false;
      air = true;
      vy = Math.sqrt(2 * gravity * height);
      return true;
    },
    update(dt, floor, stick = STICK) {
      if (!air) {
        if (floor >= y - stick) {
          y = floor;
          return 0;
        }
        air = true; // nothing under him any more
        vy = 0;
      }
      y += vy * dt - (gravity * dt * dt) / 2;
      vy -= gravity * dt;
      if (vy > 0 || y > floor) return 0;
      const speed = -vy;
      y = floor;
      vy = 0;
      air = false;
      return speed;
    },
    feet: () => y,
    reach: () => y + (air ? airStep : step),
    airborne: () => air,
    hold(height, ground = 0) {
      y = Math.max(ground, height);
      vy = 0;
      air = true;
    },
    perch() {
      vy = 0;
      air = false;
    },
    fling(up) {
      vy = up;
      air = true;
    },
    reset(ground = 0) {
      y = ground;
      vy = 0;
      air = false;
    },
  };
}
