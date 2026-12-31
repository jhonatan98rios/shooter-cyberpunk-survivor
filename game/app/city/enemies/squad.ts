import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { noiseSource, playSound } from "../core/audio";
import type { Rect } from "../core/collision";
import type { Cover } from "../cover/probe";
import { createHighlight, type Highlight } from "../core/highlight";
import type { HitResult, HitWorld } from "../core/hits";
import { rand, randIn } from "../core/math";
import type { Target } from "../core/target";
import { glowTexture, radialTexture } from "../core/textures";
import { disposeObject, type WarmItem } from "../core/three-utils";
import { createTracers, type Tracers } from "../fx/tracers";
import { think } from "./brain";
import { Enemy, EYES, hitChance, STEP_UP, type Boost, type Post } from "./enemy";
import { giveTurns, type Shooter } from "./fire-turns";
import type { Nav } from "./nav";
import { Reposition } from "./reposition";
import { createRoofs } from "./roofs";
import { isInView, spawnPoint } from "./spawn";
import { loadModel, sourceFor, type SkinnedModel, type SkinnedSource } from "./load-skinned";
import type { EnemyType } from "./types";
import { EnemyView, type SharedAssets } from "./view";

// The enemies on the street, of any mix of types: puts them there out of the target's sight, runs their brains each
// frame, does their shooting (line of sight, hit chance, tracer, sound), and clears the bodies. Who comes and when is
// up to the director (game/director.ts). Numbers are in config/enemies.ts.

export type Squad = {
  load: (loader: GLTFLoader) => Promise<void>;
  spawn: (type: EnemyType, boost?: Boost, from?: Exit) => void; // one more, out of the target's sight or getting out of a car (nothing until loaded)
  alive: () => number[]; // how many of each of the types
  bodies: () => THREE.Object3D[]; // the hitboxes of the living, for whoever aims at them
  standing: () => { body: THREE.Object3D; head: THREE.Object3D; chest: THREE.Object3D }[]; // whoever is on his feet: both hitboxes, and the place of his chest
  highlight: (k: number) => void; // 0..1: how much the living shine
  crush: (under: (x: number, z: number, radius: number, feet: number) => { x: number; z: number } | null) => void; // something heavy came down: kills everybody it says is under it, and gives the shove
  clear: () => void; // removes everybody (leaving first person)
  update: (dt: number, maxShooters: number) => void; // maxShooters: how many may shoot at the same time
  snapshot: () => { type: string; x: number; z: number; feet: number; hp: number; dead: boolean; down: boolean; anim: string }[];
  prewarm: () => WarmItem[]; // one throwaway enemy and a tracer, for the renderer's warm-up (empty until loaded)
  dispose: () => void;
};

export type Exit = { at: { x: number; z: number }; post: Post }; // where he gets out, and where he shoots from

type Opts = {
  types: readonly EnemyType[]; // every type that can appear: their models load up front
  target: Target; // who they walk toward and shoot (the player)
  world: THREE.Scene;
  hits: HitWorld; // what blocks bullets; their hitboxes are registered here
  cover?: Cover; // the cars, which stop bullets too
  onCover?: (at: THREE.Vector3, normal: THREE.Vector3) => void; // a bullet hit one
  rects: Rect[]; // building footprints and fences: collision and line of sight for the brains
  nav: Nav; // the ways of the map for people on foot: where they come from and the way to the target
  pushOut?: (p: { x: number; z: number }, radius: number, slide: number) => boolean; // keeps them out of the cars; slide: m he may move along one
  block?: (p: { x: number; z: number }, radius: number) => void; // the same, only cars standing still: one that slides on the ground stops at them
  runOver?: (p: { x: number; z: number }, radius: number, dt: number) => { damage: number; push: { x: number; z: number }; credit: boolean } | null; // a car has just hit him: health he loses, m/s he is shoved at, does the player get the kill
  simpleMaterials?: boolean; // cheap materials (low and medium quality tiers)
  // A stronger one to come instead of this one, who was left behind unhurt, if there is a place for him. Without it a
  // full street would keep the weak enemies of the first stars forever.
  relief?: (type: EnemyType) => { type: EnemyType; boost: Boost } | null;
  onKill?: (type: EnemyType) => void; // the player killed one
  shine: THREE.Color; // of the highlight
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
type Kit = { source: SkinnedSource; shared: SharedAssets; tracers: Tracers; idle: EnemyView[]; highlight: Highlight }; // idle: views of the dead, waiting for the next spawn
type Member = { enemy: Enemy; view: EnemyView; kit: Kit; line: Reposition | null }; // line: keeps him from shooting into the car he is behind

export function createSquad(opts: Opts): Squad {
  const { target, world, hits, rects, nav } = opts;
  const roofs = createRoofs(rects, nav); // the houses are in `rects` from the start

  const models = new Map<string, SkinnedModel>(); // by file
  const kits = new Map<EnemyType, Kit>(); // empty until loaded
  const members: (Member | undefined)[] = [];
  const enemies: (Enemy | undefined)[] = []; // same slots, for the brains

  // Hitboxes are invisible. They are in hits.all (the player's bullets) but not in hits.solid, so
  // the enemies' own line-of-sight ray never sees them.
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const flashMap = glowTexture();
  const blob = opts.blobShadow ? blobShadow() : null;
  const createKit = (type: EnemyType, model: SkinnedModel, source = sourceFor(model, type)): Kit => ({
    source,
    highlight: createHighlight(source.materials.values(), opts.shine),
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

  const occupied = (p: { x: number; z: number }, radius: number) => opts.pushOut?.({ ...p }, radius, 0) ?? false;

  const ray = new THREE.Raycaster();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3(); // where a shot ends (the tracers copy it)
  const tmpN = new THREE.Vector3();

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
  function spawnAt(slot: number, type: EnemyType, boost?: Boost, from?: Exit) {
    const kit = kits.get(type);
    if (!kit) throw new Error(`enemy type not loaded: ${type.name}`);
    const enemy = new Enemy(type, slot, Math.random, boost);
    const view = kit.idle.pop() ?? new EnemyView(kit.source, type, kit.shared);
    const member: Member = { enemy, view, kit, line: opts.cover ? new Reposition(enemy, { cover: opts.cover, rects, occupied }) : null };

    // next to the car he came in, or on the target's road, out of his sight (see spawn.ts)
    if (from) {
      enemy.place(from.at, target.position);
      enemy.post = from.post;
    } else place(enemy);

    for (const [mesh, part] of [[view.body, "body"], [view.head, "head"]] as const) {
      hits.addHitbox(mesh, {
        part,
        applyDamage: (amount, push) => (push ? strike(member, amount, push) : hurt(member, amount, part)),
      });
    }
    view.sync(enemy);
    world.add(view.root);
    view.play("walk");
    members[slot] = member;
    enemies[slot] = enemy;
  }

  // Something hurt him. credit: it was the player, with a weapon or a car.
  function hurt(m: Member, amount: number, part: "body" | "head", credit = true): HitResult | null {
    const r = m.enemy.takeDamage(amount, part);
    if (r?.killed) {
      m.view.hideFlash();
      m.view.setDead(true);
      removeHitboxes(m); // bullets pass through a body on the ground
      if (credit) opts.onKill?.(m.enemy.type);
    }
    return r;
  }

  // Something threw him over, a car or a blast: he loses health, falls and slides away, dead or not.
  function strike(m: Member, amount: number, push: { x: number; z: number }, credit = true): HitResult | null {
    m.view.hideFlash();
    const r = hurt(m, amount, "body", credit);
    m.enemy.knockDown(push.x, push.z);
    return r;
  }

  function place(e: Enemy) {
    const S = e.type.spawn;
    const lead = target.evasion >= S.lead.evasion && Math.random() < S.lead.chance;
    e.place(spawnPoint(nav, target.position, target.facing(tmpA), e.slot % S.lanes, S, Math.random, rects, lead), target.position);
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
  // wall is in the way and, for a miss, where the bullet ends. A car in the way does not keep him from shooting:
  // it takes the bullet, unharmed.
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

    let landed = m.enemy.rng() < hitChance(type, dist, target.hitShare);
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
    const car = opts.cover?.(from, end);
    if (car) {
      landed = false;
      end.set(car.point.x, car.point.y, car.point.z);
      opts.onCover?.(end, tmpN.copy(dir).negate());
    }
    m.kit.tracers.add(from, end);
    m.view.fireFlash();
    shotSound(dist);
    if (landed) target.takeDamage(m.enemy.damage);
    return true;
  }

  const shooters: Shooter[] = []; // refilled every frame
  function update(dt: number, maxShooters: number) {
    dt = Math.min(dt, 0.05);
    shooters.length = 0;
    roofs.watch(target.position, dt);
    for (const m of members) {
      if (!m) continue;
      const e = m.enemy;

      if (e.push.active) {
        e.push.step(e, e.type.radius, rects, dt, e.feet + STEP_UP);
        if (e.above <= STEP_UP) opts.block?.(e, e.type.radius);
      }
      e.fly(dt, rects);
      const low = e.above <= STEP_UP; // where cars can touch him

      if (e.dead) {
        e.deadT += dt;
        if (e.fall < 1 && low) opts.pushOut?.(e, e.type.radius, 0); // the car that killed him does not go through him
        m.view.sync(e); // falls backward, no death clip in the GLB
        if (e.gone) {
          remove(m);
          members[e.slot] = enemies[e.slot] = undefined;
        }
        continue;
      }

      if (e.down) {
        // cars push him along while he falls and drive over him once he lies; he gets up next to one that stands on him
        if ((e.recover(dt) || e.fall < 1) && low) opts.pushOut?.(e, e.type.radius, 0);
        m.view.sync(e);
        continue;
      }

      const { dist, ready, wantsShot } = think(nav, e, target.position, target.alive, enemies, rects, dt, roofs);
      const crash = low && !e.air ? opts.runOver?.(e, e.type.radius, dt) : null;
      if (crash) {
        strike(m, crash.damage, crash.push, crash.credit);
        opts.pushOut?.(e, e.type.radius, 0);
        m.view.sync(e);
        continue;
      }
      if (low && !e.air) opts.pushOut?.(e, e.type.radius, e.type.walkSpeed * 0.5 * dt);
      // Stuck, or the player ran away from him: he turns up near him again, as hurt as he was. Not while he can be seen.
      if (e.needsMove(dist, dt) && !isInView({ x: e.x, z: e.z, y: e.feet + EYES }, target.position, target.facing(tmpA), e.type.spawn.hideAngle, rects)) {
        const next = e.hurt ? undefined : opts.relief?.(e.type);
        if (next) {
          remove(m);
          spawnAt(e.slot, next.type, next.boost);
          continue;
        }
        place(e);
      }
      m.view.sync(e);
      const free = !target.alive || !m.line || !low || !!e.way || m.line.update(target.position, target.chest(tmpB), enemies, dt);
      shooters.push({ enemy: e, dist, ready: ready && free });
      if (wantsShot && free) e.shotDone(tryShoot(m, dist));
      m.view.play(e.clip(), e.strafing);
      m.view.animate(dt);
      m.view.tickFlash(dt);
    }
    giveTurns(shooters, maxShooters, dt);
    for (const k of kits.values()) k.tracers.update(dt);
  }

  const squad: Squad = {
    async load(loader) {
      const files = new Map(opts.types.map((t) => [t.model, t]));
      await Promise.all([...files].map(async ([file, t]) => models.set(file, await loadModel(loader, t, opts.simpleMaterials))));
      for (const t of opts.types) kits.set(t, createKit(t, models.get(t.model)!));
    },
    spawn(type, boost, from) {
      if (kits.size > 0) spawnAt(freeSlot(), type, boost, from);
    },
    alive() {
      const n = opts.types.map(() => 0);
      for (const e of enemies) if (e && !e.dead) n[opts.types.indexOf(e.type)]++;
      return n;
    },
    crush(under) {
      for (const m of members) {
        if (!m || m.enemy.dead) continue;
        const push = under(m.enemy.x, m.enemy.z, m.enemy.type.radius, m.enemy.feet);
        if (push) strike(m, m.enemy.hp, push);
      }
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
    bodies: () => members.filter((m) => m && !m.enemy.dead).map((m) => m!.view.body),
    standing: () => members.filter((m) => m && !m.enemy.dead && !m.enemy.down).map((m) => ({ body: m!.view.body, head: m!.view.head, chest: m!.view.chest })),
    highlight: (k) => kits.forEach((kit) => kit.highlight(k)),
    snapshot: () => members.filter((m): m is Member => !!m).map(({ enemy: e, view }) => ({ type: e.type.name, x: e.x, z: e.z, feet: e.feet, hp: e.hp, dead: e.dead, down: e.down, anim: view.anim })),
    dispose() {
      squad.clear();
      for (const { source, shared, tracers, idle } of kits.values()) {
        idle.forEach((v) => v.dispose());
        tracers.dispose();
        shared.bodyGeo.dispose();
        shared.headGeo.dispose();
        shared.flashMat.dispose();
        source.materials.forEach((m) => m.dispose());
        source.dead.forEach((m) => m.dispose());
      }
      hitMat.dispose();
      flashMap.dispose();
      if (blob) disposeObject(blob);
      for (const m of models.values()) disposeObject(m.scene);
    },
  };
  return squad;
}
