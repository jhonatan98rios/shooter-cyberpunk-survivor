import { PLAYER } from "../config/player";
import { PISTOL, START_WEAPON } from "../config/weapons";
import type { PedalsHeld, Toggles } from "../player/touch";
import type { PlayerStats } from "../player/stats";
import type { Upgrade } from "./upgrades";
import type { HackHud } from "../hacks/hacks";
import type { HookHud } from "../player/hook";
import type { BuildingHud } from "../buildings/buildings";
import type { AmmoState } from "../weapons/weapon";
import type { Threat } from "./director";
import { createProgression, type Progress } from "./progression";

// What the HUD shows. The game writes it, React reads it (useSyncExternalStore). No library.

export type Mode = "orbit" | "fps";
export type Status = "loading" | "ready" | "error";

// The car that matters now: the one he drives, else the one he has just shot, else the one he could get into.
export type CarHud = { hp: number; maxHp: number; driving: boolean; canEnter: boolean; kmh: number; bike: boolean };

// A big enemy with a bar of its own at the top. incoming: on its way.
export type BossHud = { name: string; hp: number; maxHp: number; incoming: boolean };

export type HudState = {
  status: Status;
  message: string; // error text when status is "error"
  mode: Mode;
  engaged: boolean; // the player is in control (pointer lock on desktop)
  touch: boolean; // on-screen touch controls instead of mouse and keyboard
  toggles: Toggles; // touch aim and run buttons
  crouched: boolean;
  pedals: PedalsHeld; // touch gas and reverse buttons
  portrait: boolean; // touch play with the screen upright: the rotate screen shows
  ammo: AmmoState;
  car: CarHud | null;
  boss: BossHud | null;
  building: BuildingHud | null; // the one he has just hit
  hack: HackHud | null; // null when he has no hack
  canJump: boolean; // he bought the super jump
  dash: number | null; // 0..1, 1 is ready; null when he has not bought it
  eyes: number | null; // the same for the turn of the falcon eyes
  hook: HookHud | null; // null when he has not bought the grapple hook
  hp: number;
  maxHp: number;
  progress: Progress;
  threat: Threat; // updated once per second
  kills: number;
  money: number; // $ made in this run
  // The level-up menu, open while not null. from, to: what the level gave (weapon numbers are those of the weapon in
  // the hands). choices: cards left to take, this one included. nextMaxHp: with the health card.
  upgrade: { level: number; choices: number; from: PlayerStats; to: PlayerStats; nextMaxHp: number; offers: Upgrade[] } | null;
  win: { first: boolean } | null; // he has just won the map: the world waits for him to flee or fight on. first: he had no badge of it
  dead: boolean;
};

export const initialHud = (): HudState => ({
  status: "loading",
  message: "",
  mode: "orbit",
  engaged: false,
  touch: false,
  toggles: { aim: false, run: false },
  crouched: false,
  pedals: { gas: false, reverse: false },
  portrait: false,
  ammo: { weapon: START_WEAPON, owned: [START_WEAPON], scoped: false, mag: PISTOL.magSize, magSize: PISTOL.magSize, reloading: false, aiming: false },
  car: null,
  boss: null,
  building: null,
  hack: null,
  canJump: false,
  dash: null,
  eyes: null,
  hook: null,
  hp: PLAYER.hp,
  maxHp: PLAYER.hp,
  progress: createProgression().get(),
  threat: { stars: 1, horde: 1, time: 0, lastStarTime: 0, won: false },
  kills: 0,
  money: 0,
  upgrade: null,
  win: null,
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
