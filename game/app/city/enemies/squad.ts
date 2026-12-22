import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { noiseSource, playSound } from "../core/audio";
import { FIRE_TURNS } from "../config/enemies";
import type { Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { rand, randIn } from "../core/math";
import type { Target } from "../core/target";
import { glowTexture, radialTexture } from "../core/textures";
import { disposeObject, type WarmItem } from "../core/three-utils";
import { createTracers, type Tracers } from "../fx/tracers";
import { think } from "./brain";
import { Enemy, hitChance } from "./enemy";
import { giveTurns, type Shooter } from "./fire-turns";
import { spawnPoint } from "./spawn";
import { loadModel, sourceFor, type SkinnedModel, type SkinnedSource } from "./load-skinned";
import type { EnemyType } from "./types";
import { EnemyView, type SharedAssets } from "./view";

// A group of enemies of any mix of types: spawns them out of the target's sight, runs their brains each frame,
// does their shooting (line of sight, hit chance, tracer, sound), and brings back a dead one after
// a delay. Numbers are in config/enemies.ts. Waves will replace the fixed count later.

export type Squad = {
  load: (loader: GLTFLoader) => Promise<void>;
  reset: () => void; // clears and spawns the starting roster out of the target's sight
  spawn: (type: EnemyType) => void; // one more
  clear: () => void; // removes everybody (leaving first person)
  update: (dt: number) => void;
  snapshot: () => { type: string; x: number; z: number; hp: number; dead: boolean; anim: string }[];
  prewarm: () => WarmItem[]; // one throwaway enemy and a tracer, for the renderer's warm-up (empty until loaded)
  dispose: () => void;
};

type Opts = {
  types: readonly EnemyType[]; // every type that can appear: their models load up front
  roster: readonly EnemyType[]; // who is there at the start
  target: Target; // who they walk toward and shoot (the player)
  world: THREE.Scene;
  hits: HitWorld; // what blocks bullets; their hitboxes are registered here
  rects: Rect[]; // building footprints, fences and walls: collision and line of sight for the brains
  simpleMaterials?: boolean; // cheap materials (low and medium quality tiers)
  onKill?: (type: EnemyType) => void; // the player killed one
  blobShadow?: boolean; // a dark spot under the feet, where there is no real shadow
};

// Flat on the road, drawn by every enemy as a clone.
function blobShadow(): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: radialTexture(true), transparent: true, opacity: 0.6, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), mat);
  mesh.position.y = 0.04;
  return mesh;
}

// What all enemies of one type share.
type Kit = { source: SkinnedSource; shared: SharedAssets; tracers: Tracers; idle: EnemyView[] }; // idle: views of the dead, waiting for the next spawn
type Member = { enemy: Enemy; view: EnemyView; kit: Kit };

export function createSquad(opts: Opts): Squad {
  const { target, world, hits, rects } = opts;

  const models = new Map<string, SkinnedModel>(); // by file
  const kits = new Map<EnemyType, Kit>(); // empty until loaded
  const members: (Member | undefined)[] = [];
  const enemies: (Enemy | undefined)[] = []; // same slots, for the brains

  // Hitboxes are invisible. They are in hits.all (the player's bullets) but not in hits.solid, so
  // the enemies' own line-of-sight ray never sees them.
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const flashMap = glowTexture();
  const blob = opts.blobShadow ? blobShadow() : null;
  const createKit = (type: EnemyType, model: SkinnedModel): Kit => ({
    source: sourceFor(model, type),
    shared: {
      bodyGeo: new THREE.BoxGeometry(...type.hitbox.body.size),
      headGeo: new THREE.SphereGeometry(type.hitbox.head.radius, 8, 6),
      hitMat,
      flashMat: new THREE.SpriteMaterial({ map: flashMap, color: new THREE.Color(...type.flash.color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
      blob,
    },
    tracers: createTracers(world, { ...type.tracer, color: new THREE.Color(...type.tracer.color) }),
    idle: [],
  });

  const ray = new THREE.Raycaster();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3(); // where a shot ends (the tracers copy it)

  // ---- audio (synthesised): quieter and duller with distance ----
  function shotSound(dist: number) {
    playSound(Math.min(0.35, 3 / (dist + 6)), 0.12, (a, out, t) => {
      const src = noiseSource(a, 0.12, 0.025);
      const bp = a.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = Math.max(700, 3500 - dist * 40);
      src.connect(bp).connect(out);
      src.start(t);
    });
  }

  // ---- spawning ----
  // The one way an enemy enters the game. A slot is a place in the group: it decides his flank and lane.
  function spawnAt(slot: number, type: EnemyType) {
    const kit = kits.get(type);
    if (!kit) throw new Error(`enemy type not loaded: ${type.name}`);
    const enemy = new Enemy(type, slot);
    const view = kit.idle.pop() ?? new EnemyView(kit.source, type, kit.shared);
    const member: Member = { enemy, view, kit };

    // on the target's road, out of his sight (see spawn.ts)
    const p = spawnPoint(target.position, target.facing(tmpA), slot, type.spawn, Math.random, rects);
    enemy.x = p.x;
    enemy.z = p.z;
    enemy.yaw = Math.atan2(target.position.x - enemy.x, target.position.z - enemy.z);

    for (const [mesh, part] of [[view.body, "body"], [view.head, "head"]] as const) {
      hits.addHitbox(mesh, {
        part,
        applyDamage: (amount) => {
          const r = enemy.takeDamage(amount, part);
          if (r?.killed) {
            view.hideFlash();
            removeHitboxes(member); // bullets pass through a body on the ground
            opts.onKill?.(type);
          }
          return r;
        },
      });
    }
    view.sync(enemy);
    world.add(view.root);
    view.play("walk");
    members[slot] = member;
    enemies[slot] = enemy;
  }

  function freeSlot(): number {
    const i = members.findIndex((m) => !m);
    return i < 0 ? members.length : i;
  }

  function removeHitboxes(m: Member) {
    hits.removeHitbox(m.view.body);
    hits.removeHitbox(m.view.head);
  }

  function remove(m: Member) {
    removeHitboxes(m);
    m.view.park();
    m.kit.idle.push(m.view); // cloning a skinned model is the slow part of a spawn
  }

  // ---- shooting ----
  // One ray from the muzzle to the target's chest, longer than the distance: it tells whether a
  // wall is in the way and, for a miss, where the bullet ends.
  function tryShoot(m: Member, dist: number): boolean {
    const type = m.enemy.type;
    const from = m.view.muzzle(tmpA);
    const aim = target.chest(tmpB);
    const dir = tmpC.copy(aim).sub(from);
    const len = dir.length();
    dir.divideScalar(len);
    ray.set(from, dir);
    ray.far = len + 15;
    const wall = ray.intersectObjects(hits.solid, true)[0];
    if (wall && wall.distance < len - 0.3) return false; // no line of sight

    const landed = m.enemy.rng() < hitChance(type, dist, target.evasion);
    const end = tmpEnd;
    if (landed) end.copy(aim);
    else {
      const M = type.miss;
      end.copy(aim).addScaledVector(dir, randIn(M.along, m.enemy.rng));
      end.x += -dir.z * rand(-M.side, M.side, m.enemy.rng);
      end.z += dir.x * rand(-M.side, M.side, m.enemy.rng);
      end.y += rand(-M.height, M.height, m.enemy.rng);
      if (wall) end.copy(from).addScaledVector(dir, Math.min(end.distanceTo(from), wall.distance));
    }
    m.kit.tracers.add(from, end);
    m.view.fireFlash();
    shotSound(dist);
    if (landed) target.takeDamage(type.damage);
    return true;
  }

  const shooters: Shooter[] = []; // refilled every frame
  function update(dt: number) {
    dt = Math.min(dt, 0.05);
    shooters.length = 0;
    for (const m of members) {
      if (!m) continue;
      const e = m.enemy;

      if (e.dead) {
        e.deadT += dt;
        m.view.sync(e); // falls backward, no death clip in the GLB
        if (e.shouldRespawn) {
          remove(m);
          spawnAt(e.slot, e.type);
        }
        continue;
      }

      // Normal pathing (nav.ts) brings him to the target. Respawn him next to it only as a last resort:
      // stuck for two checks in a row, or farther than the leash.
      if (e.stuck || Math.hypot(e.x - target.position.x, e.z - target.position.z) > e.type.leash) {
        remove(m);
        spawnAt(e.slot, e.type);
        continue;
      }

      const { dist, ready, wantsShot } = think(e, target.position, target.alive, enemies, rects, dt);
      m.view.sync(e);
      shooters.push({ enemy: e, dist, ready });
      if (wantsShot) e.shotDone(tryShoot(m, dist));
      m.view.play(e.clip(), e.strafing);
      m.view.animate(dt);
      m.view.tickFlash(dt);
    }
    giveTurns(shooters, FIRE_TURNS.max, dt);
    for (const k of kits.values()) k.tracers.update(dt);
  }

  const squad: Squad = {
    async load(loader) {
      const files = new Map(opts.types.map((t) => [t.model, t]));
      await Promise.all([...files].map(async ([file, t]) => models.set(file, await loadModel(loader, t, opts.simpleMaterials))));
      for (const t of opts.types) kits.set(t, createKit(t, models.get(t.model)!));
    },
    reset() {
      if (kits.size === 0) return; // the models are still loading: the game calls reset() again when it is ready
      squad.clear();
      opts.roster.forEach((t, i) => spawnAt(i, t));
    },
    spawn(type) {
      if (kits.size > 0) spawnAt(freeSlot(), type);
    },
    clear() {
      for (const m of members) if (m) remove(m);
      members.length = 0;
      enemies.length = 0;
    },
    update,
    prewarm() {
      return [...kits].flatMap(([type, kit]) => {
        const view = new EnemyView(kit.source, type, kit.shared);
        return [{ object: view.root, release: () => view.dispose() }, kit.tracers.prewarm()];
      });
    },
    snapshot: () => members.filter((m): m is Member => !!m).map(({ enemy: e, view }) => ({ type: e.type.name, x: e.x, z: e.z, hp: e.hp, dead: e.dead, anim: view.anim })),
    dispose() {
      squad.clear();
      for (const { source, shared, tracers, idle } of kits.values()) {
        idle.forEach((v) => v.dispose());
        tracers.dispose();
        shared.bodyGeo.dispose();
        shared.headGeo.dispose();
        shared.flashMat.dispose();
        source.materials.forEach((m) => m.dispose());
      }
      hitMat.dispose();
      flashMap.dispose();
      if (blob) disposeObject(blob);
      for (const m of models.values()) disposeObject(m.scene);
    },
  };
  return squad;
}
