import type * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ROBOT, URUBU } from "../config/machines";
import { isMachine, type Foes, type MachineKind } from "../config/enemies";
import type { WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import type { Point } from "../enemies/nav";
import type { Mark } from "../player/optics";
import type { MachineOpts } from "./parts";
import type { BossBrain } from "./boss-brain";
import { createBoss, type Boss, type BossHud } from "./boss";
import { createRiderSquad, type Riders } from "./riders";
import { createRobots, type Robots } from "./robots";

// The machines of a map, all of them behind one door. Only the kinds the map has are loaded; without any, all of this does nothing.

export type Machines = {
  load: (loader: GLTFLoader) => Promise<void>;
  spawn: (kind: MachineKind, boost: Boost) => void; // one more, out of the player's sight (nothing until loaded)
  alive: (kind: MachineKind) => number;
  sendBoss: (boost: Boost, helpers?: Boost) => boolean; // it comes, helpers: for the robots it calls; false when there is none, or it is there already
  brain: () => BossBrain | null; // what it thinks (debug.ts)
  boss: () => BossHud | null; // its health bar, while it fights
  floor: (p: Point, reach: number) => number; // m, what somebody up there stands on; -Infinity: none of them
  shake: (at: THREE.Vector3, out: THREE.Vector3) => void; // adds how far they move the picture for somebody there
  update: (dt: number, shooters: number, camera: THREE.Camera) => void; // shooters: how many of them may shoot at the same time at most
  shooting: () => number; // how many hold a turn now
  marks: () => Mark[][]; // where to aim at each of them, the best place first
  bodies: () => THREE.Object3D[]; // the hitboxes of those the hook and a hacked drone go for
  pushOut: (p: Point, radius: number, reach: number) => boolean; // keeps a person out of those lower than `reach` m
  highlight: (k: number) => void; // 0..1: how much they shine
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

// onBossDown: it has blown up.
export function createMachines(foes: Foes, opts: MachineOpts & { onBossDown: () => void }): Machines {
  const has = (kind: MachineKind) => foes.tiers.flat().some((one) => isMachine(one) && one === kind);
  const robots: Robots | null = has("robot") ? createRobots(opts) : null;
  const riders: Riders | null = has("urubu") ? createRiderSquad(opts) : null;
  let helpersBoost: Boost = { health: 1, damage: 1 };
  const boss: Boss | null = foes.boss
    ? createBoss(opts, {
        call: (n) => {
          for (let i = 0; i < n; i++) robots?.spawn(helpersBoost);
        },
        onDown: opts.onBossDown,
      })
    : null;
  const all = [robots, riders, boss].filter((s) => s !== null);

  return {
    load: async (loader) => void (await Promise.all(all.map((s) => s.load(loader)))),
    spawn(kind, boost) {
      if (kind === "robot") robots?.spawn(boost);
      else riders?.spawn(boost);
    },
    alive: (kind) => (kind === "robot" ? robots : riders)?.alive().length ?? 0,
    sendBoss(boost, helpers = boost) {
      helpersBoost = helpers;
      return boss?.send(boost) ?? false;
    },
    brain: () => boss?.brain() ?? null,
    boss: () => boss?.hud() ?? null,
    floor: (p, reach) => boss?.floor(p, reach) ?? -Infinity,
    shake: (at, out) => boss?.shake(at, out),
    update(dt, shooters, camera) {
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;
      robots?.update(dt, Math.max(1, Math.floor(shooters * ROBOT.turnShare)));
      riders?.update(dt);
      if (!boss) return;
      boss.update(dt, camera);
      for (const r of robots?.alive() ?? []) boss.pushOut(r, ROBOT.radius, -Infinity);
      for (const r of riders?.alive() ?? []) if (boss.pushOut(r, URUBU.radius, -Infinity)) r.bump();
    },
    shooting: () => robots?.shooting() ?? 0,
    marks: () => all.flatMap((s) => s.marks()),
    bodies: () => [robots, riders].flatMap((s) => s?.bodies() ?? []),
    pushOut: (p, radius, reach) => [robots, boss].map((s) => s?.pushOut(p, radius, reach)).includes(true),
    highlight: (k) => all.forEach((s) => s.highlight(k)),
    clear: () => all.forEach((s) => s.clear()),
    prewarm: () => all.flatMap((s) => s.prewarm()),
    dispose: () => all.forEach((s) => s.dispose()),
  };
}
