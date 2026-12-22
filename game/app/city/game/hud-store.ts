import { PLAYER } from "../config/player";
import { PISTOL } from "../config/weapons";
import type { AmmoState } from "../weapons/weapon";

// What the HUD shows. The game writes it, React reads it (useSyncExternalStore). No library.

export type Mode = "orbit" | "fps";
export type Status = "loading" | "ready" | "error";

export type HudState = {
  status: Status;
  message: string; // error text when status is "error"
  mode: Mode;
  engaged: boolean; // the player is in control (pointer lock on desktop)
  ammo: AmmoState;
  hp: number;
  dead: boolean;
};

export const initialHud = (): HudState => ({
  status: "loading",
  message: "",
  mode: "orbit",
  engaged: false,
  ammo: { mag: PISTOL.magSize, magSize: PISTOL.magSize, reloading: false, aiming: false },
  hp: PLAYER.hp,
  dead: false,
});

export type HudStore = {
  get: () => HudState;
  set: (patch: Partial<HudState>) => void;
  reset: () => void;
  subscribe: (fn: () => void) => () => void;
};

export function createHudStore(): HudStore {
  let state = initialHud();
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((f) => f());
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      emit();
    },
    reset() {
      state = initialHud();
      emit();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}
