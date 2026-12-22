import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PISTOL } from "../config/weapons";
import type { HitResult, HitWorld } from "../core/hits";
import { hitNormal, type WarmItem } from "../core/three-utils";
import type { PlayerStats } from "../player/stats";
import { createImpacts } from "../fx/impacts";
import { createTracers } from "../fx/tracers";
import { playPistolSound } from "./sounds";
import { createViewmodel, type ViewmodelOptions } from "./viewmodel";

// First weapon: Sig Sauer P225 pistol, hitscan, fires for as long as the trigger is held. No random rolls: the base numbers are
// in config/weapons.ts, the player's attributes (player/stats.ts) raise them. This file holds the rules: ammo, reload, cooldown, aim and the shot itself.
// The pistol in the hands is viewmodel.ts, bullet holes and sparks are fx/impacts.ts.

export type AmmoState = { mag: number; magSize: number; reloading: boolean; aiming: boolean };

export type Weapon = {
  scene: THREE.Scene; // viewmodel scene: render after the world with the depth cleared
  load: (loader: GLTFLoader, environment: THREE.Texture | null) => Promise<void>;
  setActive: (on: boolean) => void;
  isActive: () => boolean;
  update: (dt: number) => void;
  fire: () => boolean; // one shot now, if the weapon is ready
  trigger: (down: boolean) => void; // held: keeps firing at the weapon's rate, and again after a reload
  reload: () => boolean;
  aim: (on: boolean) => void; // hold to aim down the sights
  reset: () => void; // full magazine, nothing in progress (a new run)
  refresh: () => void; // the attributes changed: tell the HUD
  ammo: () => AmmoState;
  lastHit: () => { point: THREE.Vector3; distance: number; object: THREE.Object3D } | null; // result of the latest shot (tests)
  prewarm: () => WarmItem[]; // what the first shot adds to the world, for the renderer's warm-up
  dispose: () => void;
};

type Opts = {
  stats: () => PlayerStats; // damage, rate of fire, reload and magazine now
  camera: THREE.PerspectiveCamera;
  world: THREE.Scene; // receives tracers, bullet holes, sparks and the muzzle light
  hits: HitWorld; // what bullets can hit (filled by the caller once the city is built)
  canFire: () => boolean; // false while the player is not engaged (pointer not locked)
  onAmmo: (a: AmmoState) => void;
  onDamage: (r: HitResult) => void; // a bullet landed on a creature (hit marker)
  onShot?: () => void; // a round left the barrel
  view?: ViewmodelOptions;
};

export function createWeapon(opts: Opts): Weapon {
  const { camera, world, hits, stats, canFire, onAmmo, onDamage } = opts;

  const viewmodel = createViewmodel(camera, world, opts.view);
  const tracers = createTracers(world, { ...PISTOL.tracer, color: new THREE.Color(...PISTOL.tracer.color) });
  const impacts = createImpacts(world, PISTOL);

  // ---- state ----
  let active = false;
  let mag = stats().magSize;
  let cooldown = 0;
  let triggerDown = false;
  let reloadT = -1; // < 0: not reloading
  let aimWanted = false; // right button held
  let aimShown = false; // last aiming value sent to the HUD
  let lastHit: ReturnType<Weapon["lastHit"]> = null;

  const raycaster = new THREE.Raycaster();
  raycaster.far = PISTOL.range;
  const centre = new THREE.Vector2(0, 0);
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const muzzleW = new THREE.Vector3();

  const ammo = (): AmmoState => ({ mag, magSize: stats().magSize, reloading: reloadT >= 0, aiming: aimWanted && reloadT < 0 });
  const emit = () => onAmmo(ammo());

  function startReload(): boolean {
    if (!active || reloadT >= 0 || mag >= stats().magSize) return false;
    reloadT = 0;
    playPistolSound("click");
    emit();
    return true;
  }

  function fire(): boolean {
    if (!active || !canFire() || reloadT >= 0 || cooldown > 0) return false;
    if (mag <= 0) {
      playPistolSound("dry");
      cooldown = PISTOL.dryCooldown;
      startReload(); // auto-reload on an empty click
      return false;
    }
    mag--;
    cooldown = stats().shotInterval;
    playPistolSound("shot");

    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(centre, camera);
    const hit = raycaster.intersectObjects(hits.all, true)[0];
    lastHit = hit ? { point: hit.point.clone(), distance: hit.distance, object: hit.object } : null;
    viewmodel.fire(muzzleW);
    const end = hit ? hit.point : tmpV.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, PISTOL.range);
    tracers.add(muzzleW, end);
    if (hit) {
      const n = hitNormal(hit, tmpN);
      if (n.dot(raycaster.ray.direction) > 0) n.negate(); // face the shooter
      if (!hits.tagOf(hit.object)) impacts.addDecal(hit.point, n); // no bullet holes on creatures
      impacts.addSparks(hit.point, n);
      const result = hits.damage(hit.object, stats().damage);
      if (result) onDamage(result);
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
        mag = stats().magSize;
        playPistolSound("click");
        emit();
      }
    }

    const aiming = aimWanted && reloadT < 0 && canFire();
    if (aiming !== aimShown) {
      aimShown = aiming;
      emit();
    }

    viewmodel.update(dt, { aiming, dip });
    tracers.update(dt);
    impacts.update(dt);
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
      }
    },
    isActive: () => active,
    update,
    fire,
    trigger(down) {
      triggerDown = down && active;
      if (triggerDown) fire(); // no wait for the next frame
    },
    reload: startReload,
    aim(on) {
      aimWanted = on && active;
    },
    reset() {
      mag = stats().magSize;
      cooldown = 0;
      reloadT = -1;
      if (active) emit();
    },
    refresh: emit,
    ammo,
    lastHit: () => lastHit,
    prewarm: () => [tracers.prewarm(), impacts.prewarm()],
    dispose() {
      viewmodel.dispose();
      tracers.dispose();
      impacts.dispose();
    },
  };
  return w;
}
