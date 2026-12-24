import { PLAYER } from "../config/player";

// Standing or crouching: how high the player's eye is and how fast he walks. Movement asks it for both, and enemies
// aim below the eye, so a car in between covers him when he is down. Pure: no scene access, so it is unit tested.

export type Stance = {
  toggle: () => void;
  reset: () => void; // on his feet at once (a new run, a car)
  update: (dt: number, run: boolean) => void; // before movement. run: he wants to run; starting to do so gets him up
  crouched: () => boolean;
  eyeHeight: () => number; // m, moves smoothly between the two
};

export function createStance(onChange: (crouched: boolean) => void): Stance {
  const C = PLAYER.crouch;
  let crouched = false;
  let ran = false;
  let eye: number = PLAYER.eyeHeight;
  const set = (on: boolean) => {
    if (on === crouched) return;
    crouched = on;
    onChange(on);
  };
  return {
    toggle: () => set(!crouched),
    reset() {
      set(false);
      eye = PLAYER.eyeHeight;
    },
    update(dt, run) {
      if (run && !ran) set(false); // only when he starts: crouching while the key is held works
      ran = run;
      const to = crouched ? C.eyeHeight : PLAYER.eyeHeight;
      eye += (to - eye) * (1 - Math.exp(-C.rate * dt));
      if (Math.abs(to - eye) < 0.002) eye = to;
    },
    crouched: () => crouched,
    eyeHeight: () => eye,
  };
}
