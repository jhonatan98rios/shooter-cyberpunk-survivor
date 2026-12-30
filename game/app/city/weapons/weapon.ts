import * as THREE from "three";
import type { Carried } from "../player/surf";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EXPLOSION_FX } from "../config/explosions";
import { SHOT_FX, START_WEAPON, WEAPONS, type WeaponId } from "../config/weapons";
import type { HitResult, HitWorld } from "../core/hits";
import { hitNormal, type WarmItem } from "../core/three-utils";
import { weaponAt, type PlayerStats } from "../player/stats";
import { createExplosions, type BlastPlayer, type Explosion } from "../fx/explosions";
import { createImpacts } from "../fx/impacts";
import { createRockets } from "../fx/rockets";
import { createTracers } from "../fx/tracers";
import { neighbour, put, type Loadout } from "./loadout";
import { playBlast, playClick, playPump, playShot } from "./sounds";
import type { WeaponType } from "./types";
import { createViewmodel, type ViewmodelOptions } from "./viewmodel";

// The player's weapons: he carries up to four (loadout.ts) and holds one. Every weapon fires for as long as the trigger is held.
// The base numbers are in config/weapons.ts, the player's attributes (player/stats.ts) raise them. This file holds the
// rules: which one is held, ammo, reload, cooldown, aim and the shot itself (bullets, or a projectile: fx/rockets.ts).
// The weapon in the hands is viewmodel.ts, bullet holes and sparks are fx/impacts.ts.

// scoped: looking through a scope right now. weapon: the one in the hands. owned: all he carries.
export type AmmoState = { weapon: WeaponId; owned: Loadout; scoped: boolean; mag: number; magSize: number; reloading: boolean; aiming: boolean };

export type Weapon = {
  scene: THREE.Scene; // viewmodel scene: render after the world with the depth cleared
  load: (loader: GLTFLoader, environment: THREE.Texture | null) => Promise<void>;
  setActive: (on: boolean) => void;
  isActive: () => boolean;
  update: (dt: number) => void;
  fire: () => boolean; // one shot now, if the weapon is ready
  trigger: (down: boolean) => void; // held: keeps firing at the weapon's rate, and again after a reload
  sparks: (at: THREE.Vector3, normal: THREE.Vector3) => void; // somebody else's bullet hit metal
  clearMarks: (gone: (at: THREE.Vector3) => boolean) => void; // bullet holes on something that is not there any more
  explode: (at: THREE.Vector3, kind: Explosion) => void; // something else blew up, same as a missile does
  carry: (by: Carried) => void; // a car under his feet took him along
  widen: (degrees: number) => void; // the view, for a moment
  land: (hard: number) => void; // he came down from a jump, 0..1
  reload: () => boolean;
  give: (id: WeaponId, slot?: number) => boolean; // a new weapon, full and in his hands: in the first free slot, or in place of the one in `slot`
  select: (id: WeaponId) => void; // one he carries. Cancels a reload; every weapon keeps its own magazine
  cycle: (step: 1 | -1) => void;
  aim: (on: boolean) => void; // hold to aim down the sights
  reset: () => void; // back to the first weapon alone, full, nothing in progress (a new run)
  ammo: () => AmmoState;
  lastHit: () => { point: THREE.Vector3; distance: number; object: THREE.Object3D } | null; // result of the latest shot (tests)
  prewarm: () => WarmItem[]; // what the first shot adds to the world, for the renderer's warm-up
  dispose: () => void;
};

type Opts = {
  stats: () => PlayerStats; // multiply the weapon's damage and reload time
  camera: THREE.PerspectiveCamera;
  world: THREE.Scene; // receives tracers, bullet holes, sparks and the muzzle light
  hits: HitWorld; // what bullets can hit (filled by the caller once the city is built)
  canFire: () => boolean; // false while the player is not engaged (pointer not locked)
  onAmmo: (a: AmmoState) => void;
  onDamage: (r: HitResult) => void; // a bullet landed on a creature (hit marker)
  player: BlastPlayer; // explosions reach him too
  onShot?: () => void; // a round left the barrel
  view?: ViewmodelOptions;
};

export function createWeapon(opts: Opts): Weapon {
  const { camera, world, hits, canFire, onAmmo, onDamage } = opts;

  const viewmodel = createViewmodel(camera, world, { ...opts.view, onPump: playPump });
  const tracers = createTracers(world, { ...SHOT_FX.tracer, color: new THREE.Color(...SHOT_FX.tracer.color) });
  const impacts = createImpacts(world, SHOT_FX);
  const report = (results: HitResult[]) => {
    if (results.length) onDamage({ head: results.some((r) => r.head), killed: results.some((r) => r.killed) }); // one hit marker per shot
  };
  // The explosions live here because they share the muzzle light and the pool of sparks.
  const explosions = createExplosions({
    world, hits, player: opts.player,
    onBlast: (at, normal, results) => {
      playBlast();
      viewmodel.lightBlast(at);
      for (let i = 0; i < EXPLOSION_FX.sparks; i++) impacts.addSparks(at, normal);
      report(results);
    },
  });
  const rockets = createRockets(world, hits, explosions);

  // ---- state ----
  let active = false;
  let owned: Loadout = [START_WEAPON];
  let id: WeaponId = START_WEAPON;
  let type: WeaponType = WEAPONS[id];
  const stats = () => weaponAt(type, opts.stats());
  const mags = {} as Record<WeaponId, number>; // of the weapons he carries
  const fill = (k: WeaponId) => {
    mags[k] = WEAPONS[k].magSize;
  };
  fill(id);
  let cooldown = 0;
  let triggerDown = false;
  let reloadT = -1; // < 0: not reloading
  let aimWanted = false; // right button held
  let aimShown = false; // last aiming value sent to the HUD
  let scopeShown = false;
  let lastHit: ReturnType<Weapon["lastHit"]> = null;

  const raycaster = new THREE.Raycaster();
  const centre = new THREE.Vector2(0, 0);
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const muzzleW = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();

  const canAim = () => !type.dual;
  const ammo = (): AmmoState => ({ weapon: id, owned, scoped: scopeShown, mag: mags[id], magSize: type.magSize, reloading: reloadT >= 0, aiming: aimWanted && canAim() && reloadT < 0 });
  const emit = () => onAmmo(ammo());

  function startReload(): boolean {
    if (!active || reloadT >= 0 || mags[id] >= type.magSize) return false;
    reloadT = 0;
    playClick();
    emit();
    return true;
  }

  // What the raycaster's ray hits first.
  function cast() {
    const hit = raycaster.intersectObjects(hits.all, true)[0];
    lastHit = hit ? { point: hit.point.clone(), distance: hit.distance, object: hit.object } : null;
    return hit;
  }

  function bullet(): HitResult | null {
    const { origin, direction } = raycaster.ray;
    const hit = cast();
    tracers.add(muzzleW, hit ? hit.point : tmpV.copy(origin).addScaledVector(direction, type.range));
    if (!hit) return null;
    const n = hitNormal(hit, tmpN);
    if (n.dot(direction) > 0) n.negate(); // face the shooter
    if (!hits.tagOf(hit.object)) impacts.addDecal(hit.point, n); // no bullet holes on creatures
    impacts.addSparks(hit.point, n);
    return hits.damage(hit.object, stats().damage, hit.point);
  }

  function fire(): boolean {
    if (!active || !canFire() || reloadT >= 0 || cooldown > 0) return false;
    if (mags[id] <= 0) {
      playClick(true);
      cooldown = type.dryCooldown;
      startReload(); // auto-reload on an empty click
      return false;
    }
    mags[id]--;
    cooldown = type.cooldown;
    playShot(type.sound);

    camera.updateMatrixWorld(true);
    viewmodel.fire(muzzleW);
    raycaster.far = type.range;
    const ray = raycaster.ray;
    if (type.projectile) {
      raycaster.setFromCamera(centre, camera);
      const hit = cast();
      const target = hit ? hit.point : tmpV.copy(ray.origin).addScaledVector(ray.direction, type.range);
      rockets.launch(muzzleW, tmpN.copy(target).sub(muzzleW).normalize(), type.projectile, stats().damage);
    } else {
      const spread = THREE.MathUtils.lerp(type.spread.hip, type.spread.aim, viewmodel.aimed());
      const results: HitResult[] = [];
      for (let i = 0; i < type.pellets; i++) {
        raycaster.setFromCamera(centre, camera);
        const angle = Math.random() * Math.PI * 2;
        const r = Math.tan(spread) * Math.sqrt(Math.random()); // even over the circle
        ray.direction.addScaledVector(right.setFromMatrixColumn(camera.matrixWorld, 0), Math.cos(angle) * r);
        ray.direction.addScaledVector(up.setFromMatrixColumn(camera.matrixWorld, 1), Math.sin(angle) * r).normalize();
        const result = bullet();
        if (result) results.push(result);
      }
      report(results);
    }
    emit();
    opts.onShot?.();
    return true;
  }

  function update(dt: number) {
    dt = Math.min(dt, 0.05);
    if (!active) return;
    // The time a shot is late by goes into the next wait, so the rate of fire does not depend on the frame rate.
    cooldown -= dt;
    const late = Math.min(0, cooldown);
    cooldown = Math.max(0, cooldown);
    if (triggerDown && cooldown === 0 && fire()) cooldown += late;

    // reload
    let dip = 0;
    if (reloadT >= 0) {
      reloadT += dt;
      const p = reloadT / stats().reloadTime;
      dip = Math.sin(Math.min(p, 1) * Math.PI);
      if (p >= 1) {
        reloadT = -1;
        mags[id] = type.magSize;
        playClick();
        emit();
      }
    }

    const aiming = aimWanted && canAim() && reloadT < 0 && canFire();
    if (aiming !== aimShown) {
      aimShown = aiming;
      emit();
    }

    viewmodel.update(dt, { aiming, dip });
    const scoped = !!type.scope && viewmodel.aimed() > 0.9;
    if (scoped !== scopeShown) {
      scopeShown = scoped;
      emit();
    }
    tracers.update(dt);
    rockets.update(dt);
    explosions.update(dt);
    impacts.update(dt);
  }

  function hold(next: WeaponId) {
    id = next;
    type = WEAPONS[id];
    reloadT = -1;
    cooldown = type.view.drawTime; // no shot before it is up
    scopeShown = false;
    viewmodel.show(id);
  }

  function select(next: WeaponId) {
    if (next === id || !owned.includes(next)) return;
    hold(next);
    playClick();
    emit();
  }

  function give(next: WeaponId, slot?: number): boolean {
    const now = put(owned, next, slot);
    if (!now) return false;
    owned = now;
    fill(next);
    select(next);
    return true;
  }

  const w: Weapon = {
    scene: viewmodel.scene,
    load: viewmodel.load,
    setActive(on) {
      if (on === active) return;
      active = on;
      viewmodel.setActive(on);
      if (on) {
        emit();
      } else {
        cooldown = 0;
        triggerDown = false;
        reloadT = -1; // reload is cancelled when the weapon is put away
        aimWanted = false;
        aimShown = false;
        scopeShown = false;
      }
    },
    isActive: () => active,
    update,
    fire,
    trigger(down) {
      triggerDown = down && active;
      if (triggerDown) fire(); // no wait for the next frame
    },
    sparks: impacts.addSparks,
    clearMarks: impacts.clearDecals,
    carry: viewmodel.carry,
    widen: viewmodel.widen,
    land: viewmodel.land,
    explode: (at, kind) => explosions.explode(at, kind),
    reload: startReload,
    give,
    select,
    cycle: (step) => select(neighbour(owned, id, step)),
    aim(on) {
      aimWanted = on && active;
    },
    reset() {
      owned = [START_WEAPON];
      if (id !== START_WEAPON) hold(START_WEAPON);
      fill(id);
      rockets.clear();
      cooldown = 0;
      reloadT = -1;
      if (active) emit();
    },
    ammo,
    lastHit: () => lastHit,
    prewarm: () => [tracers.prewarm(), impacts.prewarm(), ...rockets.prewarm(), ...explosions.prewarm()],
    dispose() {
      viewmodel.dispose();
      tracers.dispose();
      rockets.dispose();
      explosions.dispose();
      impacts.dispose();
    },
  };
  return w;
}
