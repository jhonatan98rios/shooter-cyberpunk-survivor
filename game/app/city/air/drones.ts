import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRONES as D } from "../config/drones";
import { EVASION_MAX, OFFICER } from "../config/enemies";
import { noiseSource, playSound } from "../core/audio";
import type { Rect } from "../core/collision";
import type { HitResult, HitWorld } from "../core/hits";
import { rand } from "../core/math";
import { simplifyMaterials } from "../core/simple-materials";
import type { Target } from "../core/target";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Cover } from "../cover/probe";
import type { Boost } from "../enemies/enemy";
import { hasLineOfSight } from "../enemies/nav";
import { spawnPoint } from "../enemies/spawn";
import type { Explosion } from "../fx/explosions";
import { createPuffs, type PuffStyle } from "../fx/puffs";
import { createTracers } from "../fx/tracers";
import { DronePilot } from "./drone-pilot";

// The combat drones in the scene: models, hitboxes, light, gun, fall and blast. air/drone-pilot.ts decides what each
// one does, the director when they come. Numbers: config/drones.ts.

export type Drone = { readonly pilot: DronePilot };

export type Drones = {
  load: (loader: GLTFLoader) => Promise<void>;
  send: (count: number, boost: Boost) => void; // so many more, out of the player's sight (nothing until loaded)
  update: (dt: number, turns: number) => void; // turns: how many may shoot at the same time
  flying: () => Drone[]; // not shot down
  crash: (drone: Drone) => void; // it loses control now, and the player gets the kill
  shooting: () => number; // how many hold a turn now
  clear: () => void;
  prewarm: () => WarmItem[]; // empty until loaded
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  hits: HitWorld;
  rects: Rect[]; // buildings and fences
  cover: Cover; // cars stop their bullets
  onCover: (at: THREE.Vector3, normal: THREE.Vector3) => void;
  target: Target;
  explode: (at: THREE.Vector3, kind: Explosion) => void;
  onKill: () => void; // the player brought one down
  simpleMaterials: boolean;
  liveShadows: boolean;
};

// eye: its own material, the light changes colour
type View = { root: THREE.Group; box: THREE.Mesh; rotors: THREE.Object3D[]; eye: THREE.MeshBasicMaterial };
type Member = Drone & { view: View; sees: boolean; sightT: number; puffT: number };

const SMOKE: PuffStyle = { life: [0.5, 0.9], size: [0.1, 0.4], rise: [0.4, 1], drift: 0.4 };
const SMOKE_COLOR = new THREE.Color(0.09, 0.09, 0.11);

export function createDrones({ world, hits, rects, cover, onCover, target, explode, onKill, simpleMaterials, liveShadows }: Opts): Drones {
  let model: THREE.Group | null = null;
  let members: Member[] = [];
  const idle: View[] = []; // of the fallen, for the next ones
  const views: View[] = []; // all there are
  const boxGeo = new THREE.BoxGeometry(...D.hitbox);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const calm = new THREE.Color(...D.light.calm);
  const angry = new THREE.Color(...D.light.angry);
  const tracers = createTracers(world, { ...D.tracer, color: new THREE.Color(...D.tracer.color) });
  const smoke = createPuffs(world, { count: 40, opacity: 0.6 });

  const ray = new THREE.Raycaster();
  const from = new THREE.Vector3();
  const chest = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const look = new THREE.Vector3();

  function makeView(): View {
    const root = new THREE.Group();
    root.rotation.order = "YXZ";
    const copy = model!.clone(true); // shares geometry and materials
    const eye = new THREE.MeshBasicMaterial({ color: calm });
    const rotors: THREE.Object3D[] = [];
    copy.traverse((o) => {
      if (o.name.startsWith("Rotor_")) rotors.push(o);
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = liveShadows;
      if ((o.material as THREE.Material).name === "DR_eye") o.material = eye;
    });
    const box = new THREE.Mesh(boxGeo, hitMat); // invisible, in hits.all only
    root.add(copy, box);
    const view = { root, box, rotors, eye };
    views.push(view);
    return view;
  }

  const place = () => spawnPoint(target.position, target.facing(look), Math.floor(Math.random() * OFFICER.spawn.lanes), OFFICER.spawn, Math.random, rects);

  function hurt(m: Member, amount: number): HitResult | null {
    if (m.pilot.state !== "flying") return null;
    const killed = m.pilot.takeDamage(amount);
    if (killed) down(m);
    return { head: false, killed };
  }
  // It falls from here on: bullets go past it.
  function down(m: Member) {
    hits.removeHitbox(m.view.box);
    onKill();
  }

  function remove(m: Member) {
    hits.removeHitbox(m.view.box);
    m.view.root.removeFromParent();
    idle.push(m.view);
  }

  function sync({ pilot: p, view }: Member, dt: number) {
    view.root.position.set(p.x, p.y, p.z);
    view.root.rotation.set(p.pitch, p.yaw, -p.roll);
    if (p.state === "flying") view.rotors.forEach((r, i) => (r.rotation.y += (i % 2 ? -1 : 1) * D.rotor * dt));
    view.eye.color.copy(p.attacking ? angry : calm);
    view.root.updateMatrixWorld();
  }

  function clearLine(m: Member): boolean {
    if (!hasLineOfSight(m.pilot, target.position, rects)) return false;
    m.view.root.localToWorld(from.set(...D.gun.muzzle));
    dir.copy(target.chest(chest)).sub(from);
    ray.far = dir.length() - 0.3;
    ray.set(from, dir.normalize());
    return ray.intersectObjects(hits.solid, true).length === 0;
  }

  function shoot(m: Member) {
    const G = D.gun;
    m.view.root.localToWorld(from.set(...G.muzzle));
    target.chest(chest);
    let landed = Math.random() < G.hitChance * (1 - EVASION_MAX * target.evasion);
    if (!landed) {
      chest.x += rand(-G.miss, G.miss);
      chest.z += rand(-G.miss, G.miss);
      chest.y = 0;
    }
    const car = cover(from, chest);
    if (car) {
      landed = false;
      dir.copy(from).sub(chest).normalize();
      onCover(chest.set(car.point.x, car.point.y, car.point.z), dir);
    }
    tracers.add(from, chest);
    shotSound(from.distanceTo(chest));
    if (landed) target.takeDamage(G.damage * m.pilot.damage);
  }

  // Thin and high, not to be taken for a gun of the police.
  function shotSound(dist: number) {
    playSound(Math.min(0.2, 2 / (dist + 6)), 0.08, (a, out, t) => {
      const src = noiseSource(a, 0.08, 0.015);
      const hp = a.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2600;
      src.connect(hp).connect(out);
      src.start(t);
    });
  }

  // The buzz of the nearest one, in short pieces as time passes, so a pause silences it.
  let buzzT = 0;
  function buzz(dt: number) {
    const B = D.buzz;
    if ((buzzT -= dt) > 0 || !members.length) return;
    buzzT = B.every;
    const dist = Math.min(...members.map((m) => m.view.root.position.distanceTo(target.position)));
    if (dist > B.far) return;
    playSound(B.gain * Math.min(1, B.near / dist), B.every * 1.6, (a, out, t) => {
      const o = a.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 190 + Math.random() * 14;
      o.connect(out);
      o.start(t);
      o.stop(t + B.every * 1.6);
    });
  }

  function clear() {
    members.forEach(remove);
    members = [];
    smoke.clear();
  }

  return {
    async load(loader) {
      const { scene } = await loader.loadAsync(D.model);
      if (simpleMaterials) simplifyMaterials(scene);
      model = scene;
    },
    send(count, boost) {
      if (!model) return;
      const at = place();
      for (let i = 0; i < count; i++) {
        const pilot = new DronePilot({ x: at.x + rand(-2, 2), z: at.z + rand(-2, 2) }, boost);
        const m: Member = { pilot, view: idle.pop() ?? makeView(), sees: false, sightT: rand(0, D.sightEvery), puffT: 0 };
        hits.addHitbox(m.view.box, { part: "body", applyDamage: (amount) => hurt(m, amount) });
        world.add(m.view.root);
        members.push(m);
        sync(m, 0);
      }
    },
    update(dt, turns) {
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;
      tracers.update(dt);
      smoke.update(dt);
      let holding = members.filter((m) => m.pilot.attacking).length;
      const others = members.filter((m) => m.pilot.state === "flying").map((m) => m.pilot);
      for (const m of [...members]) {
        const p = m.pilot;
        if (p.state === "flying") {
          if (Math.hypot(p.x - target.position.x, p.z - target.position.z) > D.lost) p.place(place());
          if ((m.sightT -= dt) <= 0) {
            m.sightT = D.sightEvery;
            m.sees = target.alive && clearLine(m);
          }
        } else if ((m.puffT -= dt) <= 0) {
          m.puffT = 0.04;
          smoke.add(m.view.root.position, SMOKE, SMOKE_COLOR);
        }
        const before = p.attacking;
        p.update(dt, { prey: target.position, sees: m.sees && target.alive, mayShoot: holding < turns, others, rects }, {
          shoot: () => shoot(m),
          crash: () => explode(from.set(p.x, p.y, p.z), D.explosion),
        });
        if (p.attacking && !before) holding++;
        sync(m, dt);
        if (p.state !== "crashed") continue;
        remove(m);
        members.splice(members.indexOf(m), 1);
      }
      buzz(dt);
    },
    crash(drone) {
      const m = members.find((o) => o === drone);
      if (m?.pilot.state !== "flying") return;
      m.pilot.drop();
      down(m);
    },
    flying: () => members.filter((m) => m.pilot.state === "flying"),
    shooting: () => members.filter((m) => m.pilot.attacking).length,
    clear,
    prewarm() {
      if (!model) return [];
      const view = makeView();
      idle.push(view);
      return [{ object: view.root }, tracers.prewarm()];
    },
    dispose() {
      clear();
      for (const v of views) v.eye.dispose();
      if (model) disposeObject(model);
      boxGeo.dispose();
      hitMat.dispose();
      tracers.dispose();
      smoke.dispose();
    },
  };
}
