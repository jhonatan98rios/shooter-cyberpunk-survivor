import { FIRE_TURNS } from "../config/enemies";
import { randIn } from "../core/math";
import type { Enemy } from "./enemy";

// Who may shoot. Everybody closes in, but only `max` enemies hold a turn at a time, so a big group is dangerous
// without being an instant death. A turn lasts a few seconds, then he rests and the next one gets his chance.
// Those who can shoot now (alive, in range, with a clear line) and are not resting go first, nearest first.
// Pure: no scene access, so it is unit tested.

export type Shooter = { enemy: Enemy; dist: number; ready: boolean }; // ready: in range and in sight of the target

export function giveTurns(shooters: Shooter[], max: number, dt: number) {
  const T = FIRE_TURNS;
  let holders = 0;
  for (const { enemy: e, ready } of shooters) {
    e.restT = Math.max(0, e.restT - dt);
    if (e.turnT <= 0) continue;
    e.turnT -= dt;
    if (e.turnT <= 0 || !ready || e.dead) {
      e.turnT = 0;
      e.restT = T.rest;
    } else holders++;
  }
  for (; holders < max; holders++) {
    let best: Shooter | null = null;
    for (const s of shooters) {
      if (!s.ready || s.enemy.dead || s.enemy.turnT > 0) continue;
      if (!best || s.enemy.restT < best.enemy.restT || (s.enemy.restT === best.enemy.restT && s.dist < best.dist)) best = s;
    }
    if (!best) return;
    const e = best.enemy;
    e.turnT = randIn(T.hold, e.rng);
    e.shootT = Math.max(e.shootT, randIn(T.windup, e.rng)); // he takes aim first: never a shot on the very frame
  }
}
