import { COVER } from "../config/cover";
import { PLAYER } from "../config/player";
import { groundAt } from "../core/ground";
import type { Cover, P3 } from "../cover/probe";

// Standing or crouching: how high the player's eye is and how fast he walks. Movement asks it for both, and enemies
// aim below the eye, so a car in between covers him when he is down. Aiming at a car right in front of him gets him up
// to shoot over it, until he lets go of the aim. Pure: no scene access, so it is unit tested.

export type Stance = {
  toggle: () => void;
  reset: () => void; // on his feet at once (a new run, a car)
  aim: (on: boolean) => void; // the aim button is held
  update: (dt: number, run: boolean, view: View) => void; // before movement. run: he wants to run; starting to do so gets him up
  crouched: () => boolean; // also while he is up only to aim
  eyeHeight: () => number; // m, moves smoothly between the two
};

export type View = { x: number; z: number; dir: P3 }; // where he is and the unit vector he looks along

export function createStance(cover: Cover, onChange: (crouched: boolean) => void): Stance {
  const C = PLAYER.crouch;
  let crouched = false;
  let ran = false;
  let aiming = false;
  let raised = false; // up to aim over a car
  let eye: number = PLAYER.eyeHeight;
  const set = (on: boolean) => {
    if (on === crouched) return;
    crouched = on;
    onChange(on);
  };
  // Always from the crouched height, or he would lose sight of the car as he gets up.
  const carAhead = ({ x, z, dir }: View) => {
    const { reach, margin } = COVER.rise;
    const y = groundAt(x, z) + C.eyeHeight - margin;
    return !!cover({ x, y, z }, { x: x + dir.x * reach, y: y + dir.y * reach, z: z + dir.z * reach });
  };
  return {
    toggle: () => set(!crouched),
    reset() {
      set(false);
      raised = false;
      eye = PLAYER.eyeHeight;
    },
    aim(on) {
      aiming = on;
    },
    update(dt, run, view) {
      if (run && !ran) set(false); // only when he starts: crouching while the key is held works
      ran = run;
      raised = crouched && aiming && (raised || carAhead(view)); // once up he stays up until the aim ends
      const to = crouched && !raised ? C.eyeHeight : PLAYER.eyeHeight;
      eye += (to - eye) * (1 - Math.exp(-C.rate * dt));
      if (Math.abs(to - eye) < 0.002) eye = to;
    },
    crouched: () => crouched,
    eyeHeight: () => eye,
  };
}
