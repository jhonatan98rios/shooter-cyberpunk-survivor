import { LOOSE_BIKES } from "../config/bikes";
import { DESTRUCTIBLE } from "../config/buildings";
import { PANAMERA, type CarType } from "../config/cars";
import { DRONES } from "../config/drones";
import { isMachine, POLICE, type Foes } from "../config/enemies";
import { HELICOPTER } from "../config/helicopter";
import { BOSS, ROBOT, URUBU } from "../config/machines";
import { PATROL } from "../config/patrols";
import { HANDS, WEAPONS } from "../config/weapons";
import { ASSETS } from "../config/assets";
import type { Lot } from "../maps/lot";

// Downloads what the city needs while the player is still in the menu, so the first load finds it in the browser's
// cache. Only the download: nothing is decoded here, and the game loads everything itself, preloaded or not.
// No Three.js in here: the menu stays light.

export const DRACO_PATH = "/draco/gltf/";
const AT_ONCE = 4;

// Everything the game downloads to play on a map with these lots, types of parked cars and enemies, the heavy kinds first.
export const gameFiles = (lots: readonly Lot[], parked: readonly CarType[] = [PANAMERA], foes: Foes = POLICE): string[] => [
  ...new Set([
    ...[...PATROL.cars.map((c) => c.type), ...parked].flatMap((t) => [t.model, t.wreck, ...(t.skins ?? [])]).filter((f) => f !== undefined),
    ...foes.tiers.flat().flatMap((t) => (!isMachine(t) ? [t.model] : t === "robot" ? [ROBOT.model] : [...URUBU.models, LOOSE_BIKES.rider])),
    ...(foes.boss ? [BOSS.model] : []),
    ...lots.map((l) => `/3D/${ASSETS[l.asset].file}.glb`),
    ...Object.entries(DESTRUCTIBLE).filter(([asset]) => lots.some((l) => l.asset === asset)).map(([, t]) => t.model),
    HANDS.model,
    ...Object.values(WEAPONS).map((w) => `${w.asset}.glb`),
    HELICOPTER.model,
    DRONES.model,
    `${DRACO_PATH}draco_wasm_wrapper.js`,
    `${DRACO_PATH}draco_decoder.wasm`,
  ]),
];

const done = new Set<string>(); // back in the menu after a run: do not ask for them again

// Returns what stops it: downloads under way go on, no new one starts.
export function preload(files: readonly string[]): () => void {
  let stopped = false;
  const queue = files.filter((f) => !done.has(f));
  const worker = async () => {
    for (let file = queue.shift(); file && !stopped; file = queue.shift()) {
      try {
        const response = await fetch(file, { priority: "low" });
        await response.arrayBuffer(); // only a body read to its end is sure to be in the cache
        if (response.ok) done.add(file);
      } catch {
        return; // offline or a bad connection: the game will try again and say so
      }
    }
  };
  for (let i = 0; i < AT_ONCE; i++) void worker();
  return () => {
    stopped = true;
  };
}
