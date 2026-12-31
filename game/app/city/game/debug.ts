import type * as THREE from "three";
import type { Driving } from "../cars/driving";
import type { Drones } from "../air/drones";
import type { Helicopter } from "../air/helicopter";
import type { Buildings } from "../buildings/buildings";
import type { Hacks } from "../hacks/hacks";
import type { Machines } from "../machines/machines";
import type { Fleet } from "../cars/fleet";
import type { Quality } from "../config/quality";
import type { HitWorld } from "../core/hits";
import type { Squad } from "../enemies/squad";
import type { EnemyType } from "../enemies/types";
import type { Input } from "../player/input";
import type { Movement } from "../player/movement";
import type { Stance } from "../player/stance";
import type { PlayerStats } from "../player/stats";
import type { CityMap } from "../maps/types";
import type { Weapon } from "../weapons/weapon";
import type { Lots, PlacedInfo } from "../world/lots";
import type { WeaponId } from "../config/weapons";
import type { Chance } from "./draw";
import type { Director } from "./director";
import type { Mode } from "./hud-store";
import type { Patrols } from "./patrols";
import type { Progress } from "./progression";

// Test hook for browser checks: teleport, aim, read enemy and hit state from the console or from
// a browser-driving script. Installed only outside production builds.

export type AvenueDebug = {
  renderer: THREE.WebGLRenderer; // renderer.info shows GPU memory and draw calls
  camera: THREE.PerspectiveCamera; // turn it with lookAt while the game is paused
  quality: Quality; // the tier in use (?quality=low|medium|high|max forces one)
  placed: PlacedInfo[];
  lots: Lots; // lots.stats() tells how many lots and parts are in view
  setView: (v: string) => void;
  fences: CityMap["fences"];
  input: Input;
  movement: Movement;
  stance: Stance;
  setMode: (m: Mode) => void;
  weapon: Weapon;
  squad: Squad;
  enemies: readonly EnemyType[]; // of this map, weakest first: squad.spawn(enemies[0]) brings one
  hits: HitWorld;
  fleet: Fleet;
  driving: Driving;
  patrols: Patrols; // patrols.send(2, [1, 1, 1], { health: 1, damage: 1 }) brings a car with three troopers
  buildings: Buildings; // buildings.demolish(buildings.list()[0].lot) brings one down
  helicopter: Helicopter; // helicopter.send({ health: 1, damage: 1 }) brings it now
  drones: Drones; // drones.send(3, { health: 1, damage: 1 }) brings a group now
  machines: Machines; // machines.spawn("robot", { health: 1, damage: 1 }) brings one now
  hacks: Hacks; // hacks.begin(["carHack"]) gives it without the shop, hacks.press() is the key
  dash: () => void; // run pressed twice
  aim: (on: boolean) => void; // the aim button
  aimTwice: () => boolean; // pressed twice: the falcon eyes
  jump: () => void; // the jump key: in the air the grapple hook
  player: () => { hp: number; dead: boolean; stats: PlayerStats } & Progress;
  gainXp: (xp: number) => void;
  odds: () => Chance<WeaponId>[]; // of each weapon to be on the next level-up card
  director: Director;
  strike: () => void; // lightning in the clouds now (not on the low tier)
  step: (seconds: number) => void; // plays that much time at once, in steps of 1/30 s
};

declare global {
  interface Window {
    __avenue?: AvenueDebug;
  }
}

export function installDebug(api: AvenueDebug) {
  if (process.env.NODE_ENV === "production") return;
  window.__avenue = api;
}

export function removeDebug() {
  delete window.__avenue;
}
