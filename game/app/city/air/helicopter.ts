import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HELICOPTER as H } from "../config/helicopter";
import { noiseSource, playSound } from "../core/audio";
import { roofUnder, type Rect } from "../core/collision";
import type { Cover } from "../cover/probe";
import { createHighlight, materialsOf, type Highlight } from "../core/highlight";
import type { HitResult, HitWorld } from "../core/hits";
import { rand } from "../core/math";
import { simplifyMaterials } from "../core/simple-materials";
import type { Target } from "../core/target";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import { hasLineOfSight, type Nav } from "../enemies/nav";
import type { Explosion } from "../fx/explosions";
import { createPuffs, type PuffStyle } from "../fx/puffs";
import { createTracers } from "../fx/tracers";
import type { Mark } from "../player/optics";
import { Pilot, type PilotEvents, type Prey } from "./pilot";

// The attack helicopter in the scene: its model, hitboxes, searchlight, gun, rockets and its end. air/pilot.ts decides
// what it does. There is one at most. Numbers: config/helicopter.ts.

export type Helicopter = {
  load: (loader: GLTFLoader) => Promise<void>;
  send: (boost: Boost) => boolean; // one comes; false when there is one already or the model is not there
  update: (dt: number) => void;
  pilot: () => Pilot | null; // the one in the air
  marks: () => Mark[]; // where to aim at it, the tail rotor first; none unless it flies
  highlight: (k: number) => void; // 0..1: how much it shines
  clear: () => void;
  prewarm: () => WarmItem[]; // empty until loaded
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  hits: HitWorld;
  rects: Rect[]; // buildings and fences: a cheap first look for a clear line
  nav: Nav; // the roads of the map
  cover: Cover; // the cars: they stop its bullets, but it shoots all the same
  onCover: (at: THREE.Vector3, normal: THREE.Vector3) => void; // a bullet hit one
  target: Target;
  explode: (at: THREE.Vector3, kind: Explosion) => void;
  onCrash: () => void; // shot down, and on the ground now
  shine: THREE.Color; // of the highlight
  simpleMaterials: boolean;
  liveShadows: boolean;
};

const box = ({ size, at }: { size: readonly [number, number, number]; at: readonly [number, number, number] }) =>
  new THREE.BoxGeometry(...size).translate(...at);

const SMOKE: PuffStyle = { life: [0.9, 1.6], size: [0.5, 1.8], rise: [0.6, 1.6], drift: 0.6 };
const FLAME: PuffStyle = { life: [0.4, 0.8], size: [0.35, 0.9], rise: [1.5, 3.5], drift: 1 };
const SMOKE_COLOR = new THREE.Color(0.06, 0.06, 0.08);
const FLAME_COLOR = new THREE.Color(4, 1.3, 0.3);

export function createHelicopter({ world, hits, rects, nav, cover, onCover, target, explode, onCrash, shine: shineColor, simpleMaterials, liveShadows }: Opts): Helicopter {
  const root = new THREE.Group();
  root.rotation.order = "YXZ";
  let rotors: { main?: THREE.Object3D; tail?: THREE.Object3D } = {};
  let loaded = false;
  let pilot: Pilot | null = null;

  // Invisible, in hits.all only (like the enemies').
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const body = new THREE.Mesh(mergeGeometries(H.body.map(box)), hitMat);
  const tail = new THREE.Mesh(box(H.tail), hitMat);
  root.add(body, tail);
  const cabinAt = new THREE.Object3D();
  cabinAt.position.set(...H.cabin);
  const tailAt = new THREE.Object3D();
  tailAt.position.set(...H.tail.at);
  root.add(cabinAt, tailAt);
  const marks: Mark[] = [{ at: tailAt, box: tail, weak: true, behind: [body] }, { at: cabinAt, box: body }];
  let highlight: Highlight = () => {};

  // The searchlight: a see-through cone from the nose to the player, red while it aims at him.
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: H.light.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beamGeo = new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2); // tip at the origin, opens towards +Z
  const reach = beamGeo.getAttribute("position");
  // it fades out on the way: the player stands in its end
  beamGeo.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: reach.count }, (_, i) => Array(3).fill(1 - reach.getZ(i))).flat(), 3));
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.raycast = () => {};
  beam.visible = false;
  const calm = new THREE.Color(...H.light.calm);
  const angry = new THREE.Color(...H.light.angry);

  const tracers = createTracers(world, { ...H.tracer, color: new THREE.Color(...H.tracer.color) });

  // Rockets in the air, each with its mark on the ground. A pair at a time, and they land long before the next one.
  const M = H.rockets.mark;
  const slugMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.6), fog: false });
  const slugGeo = new THREE.BoxGeometry(1, 1, 5).scale(H.rockets.size, H.rockets.size, H.rockets.size);
  const markMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...M.color), transparent: true, opacity: M.opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const ringGeo = new THREE.RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(0.93, 40).rotateX(-Math.PI / 2);
  const rockets = H.rockets.pods.map(() => {
    const slug = new THREE.Mesh(slugGeo, slugMat);
    const mark = new THREE.Group();
    const disc = new THREE.Mesh(discGeo, markMat);
    mark.add(new THREE.Mesh(ringGeo, markMat), disc);
    mark.scale.setScalar(H.rockets.explosion.radius);
    slug.visible = mark.visible = false;
    world.add(slug, mark);
    return { slug, mark, disc, from: new THREE.Vector3(), to: new THREE.Vector3(), t: -1, damage: 1 }; // t: s in the air, < 0 none
  });

  // Smoke from the engines when it is hurt, smoke and flames where it lies.
  const smoke = createPuffs(world, { count: 60, opacity: 0.6 });
  const flames = createPuffs(world, { count: 40, opacity: 0.85, glow: true });
  const wreck = new THREE.Vector3();
  let burnT = 0; // s the fire still burns
  let puffT = 0;

  const ray = new THREE.Raycaster();
  const chest = new THREE.Vector3();
  const from = new THREE.Vector3();
  const dir = new THREE.Vector3();

  const prey: Prey = { x: 0, z: 0, vx: 0, vz: 0, alive: true };
  let sees = false;
  let sightT = 0;

  const floor = () => roofUnder(target.position, 0.4, rects, target.position.y); // m, what he stands on

  const events: PilotEvents = {
    shoot() {
      const G = H.gun;
      spot(G.muzzle, from);
      target.chest(chest);
      let landed = Math.random() < G.hitChance * target.hitShare;
      if (!landed) {
        // past him, into the ground
        chest.x += rand(-G.miss, G.miss);
        chest.z += rand(-G.miss, G.miss);
        chest.y = floor();
      }
      const car = cover(from, chest);
      if (car) {
        landed = false;
        dir.copy(from).sub(chest).normalize();
        onCover(chest.set(car.point.x, car.point.y, car.point.z), dir);
      }
      tracers.add(from, chest);
      gunSound(from.distanceTo(chest));
      if (landed) target.takeDamage(G.damage * pilot!.damage);
    },
    rocket(pod, at) {
      const r = rockets[pod];
      spot(H.rockets.pods[pod], r.from);
      const ground = roofUnder(at, 0.4, rects, target.position.y);
      r.to.set(at.x, ground, at.z);
      r.t = 0;
      r.damage = pilot!.damage;
      r.mark.position.set(at.x, ground + M.height, at.z);
      r.slug.lookAt(dir.copy(r.to).sub(r.from).add(r.slug.position.copy(r.from)));
      r.slug.visible = r.mark.visible = true;
      gunSound(r.from.distanceTo(r.to) / 2);
    },
    crash() {
      wreck.set(pilot!.x, 0.6, pilot!.z);
      explode(wreck, H.explosion);
      burnT = H.crash.burn;
    },
  };

  // Heavier than the enemies' guns, duller with distance.
  function gunSound(dist: number) {
    playSound(Math.min(0.4, 10 / (dist + 10)), 0.16, (a, out, t) => {
      const src = noiseSource(a, 0.16, 0.04);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = Math.max(700, 2600 - dist * 20);
      src.connect(lp).connect(out);
      src.start(t);
    });
  }

  // The beat of the blades. Made one by one as time passes, so a pause silences it.
  let beatT = 0;
  function beat(dt: number) {
    const S = H.sound;
    if ((beatT -= dt) > 0) return;
    beatT = S.every;
    const dist = root.position.distanceTo(target.position);
    if (dist > S.far) return;
    playSound(S.gain * Math.min(1, S.near / dist), 0.11, (a, out, t) => {
      const src = noiseSource(a, 0.11, 0.03);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 420;
      src.connect(lp).connect(out);
      src.start(t);
      const o = a.createOscillator();
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.09);
      o.connect(out);
      o.start(t);
      o.stop(t + 0.11);
    });
  }

  function flyRockets(dt: number) {
    const { flight, explosion } = H.rockets;
    for (const r of rockets) {
      if (r.t < 0) continue;
      r.t += dt;
      const k = Math.min(1, r.t / flight);
      r.slug.position.lerpVectors(r.from, r.to, k * k); // it speeds up
      r.disc.scale.setScalar(Math.max(0.01, k));
      if (k < 1) continue;
      drop(r);
      explode(r.to, { ...explosion, player: { ...explosion.player, damage: explosion.player.damage * r.damage } });
    }
  }
  const drop = (r: (typeof rockets)[number]) => {
    r.t = -1;
    r.slug.visible = r.mark.visible = false;
  };

  function burn(dt: number) {
    smoke.update(dt);
    flames.update(dt);
    burnT -= dt;
    puffT -= dt;
    if (puffT > 0) return;
    if (burnT > 0) {
      puffT = 0.05;
      const at = chest.copy(wreck);
      at.x += rand(-1.6, 1.6);
      at.z += rand(-1.6, 1.6);
      flames.add(at, FLAME, FLAME_COLOR);
      if (Math.random() < 0.4) smoke.add(at.setY(1.5), SMOKE, SMOKE_COLOR);
      return;
    }
    const hurt = pilot ? 1 - pilot.hp / pilot.maxHp / H.smoke.from : 0; // 0 at H.smoke.from of its health, 1 when it falls
    if (hurt <= 0) return;
    puffT = 1 / (H.smoke.rate * Math.max(0.3, hurt));
    spot([rand(-0.8, 0.8), 1, -1.4], chest);
    smoke.add(chest, SMOKE, SMOKE_COLOR);
    if (pilot!.state === "falling") flames.add(chest, FLAME, FLAME_COLOR);
  }

  // A point of the helicopter in the world.
  const spot = (at: readonly [number, number, number], out: THREE.Vector3) => root.localToWorld(out.set(...at));

  function look(): boolean {
    if (!hasLineOfSight(pilot!, target.position, rects)) return false;
    spot(H.gun.muzzle, from);
    dir.copy(target.chest(chest)).sub(from);
    ray.far = dir.length() - 0.3;
    ray.set(from, dir.normalize());
    return ray.intersectObjects(hits.solid, true).length === 0;
  }

  // Where he is and how fast he goes, on foot or in a car.
  function track(dt: number) {
    const { x, z } = target.position;
    if (dt > 0) {
      const k = 1 - Math.exp(-6 * dt);
      const v = [(x - prey.x) / dt, (z - prey.z) / dt];
      if (Math.hypot(...v) < 60) { // more is a jump to somewhere else
        prey.vx += (v[0] - prey.vx) * k;
        prey.vz += (v[1] - prey.vz) * k;
      }
    }
    Object.assign(prey, { x, z, alive: target.alive });
  }

  const hurt = (amount: number, head: boolean): HitResult | null => {
    if (!pilot || pilot.state !== "flying") return null;
    const killed = pilot.takeDamage(amount * (head ? H.weakMul : 1));
    if (killed) disarm();
    return { head, killed };
  };
  const disarm = () => {
    hits.removeHitbox(body);
    hits.removeHitbox(tail);
    beam.visible = false;
  };

  function pose(dt: number) {
    if (!pilot) return;
    root.position.set(pilot.x, pilot.y, pilot.z);
    root.rotation.set(pilot.pitch, pilot.yaw, -pilot.roll);
    if (rotors.main) rotors.main.rotation.y += H.rotor.main * dt;
    if (rotors.tail) rotors.tail.rotation.x += H.rotor.tail * dt;
    root.updateMatrixWorld();
  }

  function shine() {
    beam.visible = sees && pilot!.state === "flying";
    if (!beam.visible) return;
    spot(H.light.at, beam.position);
    target.chest(chest).y = floor();
    beam.lookAt(chest);
    beam.scale.set(H.light.radius, H.light.radius, beam.position.distanceTo(chest));
    beamMat.color.copy(pilot!.aiming ? angry : calm);
  }

  function clear() {
    if (pilot) disarm();
    pilot = null;
    rockets.forEach(drop);
    smoke.clear();
    flames.clear();
    burnT = 0;
    root.removeFromParent();
    beam.visible = false;
  }

  return {
    async load(loader) {
      const { scene } = await loader.loadAsync(H.model);
      if (simpleMaterials) simplifyMaterials(scene);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = liveShadows;
      });
      rotors = { main: scene.getObjectByName("Rotor_Main"), tail: scene.getObjectByName("Rotor_Tail") };
      highlight = createHighlight(materialsOf(scene), shineColor);
      root.add(scene);
      world.add(beam);
      loaded = true;
    },
    send(boost) {
      if (!loaded || pilot) return false;
      track(0);
      prey.vx = prey.vz = 0;
      pilot = new Pilot(nav, target.position, boost);
      sees = false;
      hits.addHitbox(body, { part: "body", applyDamage: (amount) => hurt(amount, false) });
      hits.addHitbox(tail, { part: "head", applyDamage: (amount) => hurt(amount, true) });
      world.add(root);
      pose(0);
      return true;
    },
    update(dt) {
      dt = Math.min(dt, 0.05);
      if (dt <= 0) return;
      tracers.update(dt);
      flyRockets(dt);
      burn(dt);
      if (!pilot) return;
      track(dt);
      if ((sightT -= dt) <= 0) {
        sightT = H.sightEvery;
        sees = pilot.state === "flying" && target.alive && look();
      }
      pilot.update(dt, prey, sees, events);
      if (pilot.state === "crashed") {
        pilot = null;
        root.removeFromParent();
        return onCrash();
      }
      pose(dt);
      shine();
      beat(dt);
    },
    pilot: () => pilot,
    marks: () => (pilot?.state === "flying" ? marks : []),
    highlight: (k) => highlight(k),
    clear,
    prewarm: () => (loaded ? [{ object: root.clone() }, { object: new THREE.Mesh(beam.geometry, beamMat) }, tracers.prewarm(), { object: new THREE.Mesh(slugGeo, slugMat) }, { object: new THREE.Mesh(ringGeo, markMat) }] : []),
    dispose() {
      clear();
      disposeObject(root);
      beam.removeFromParent();
      disposeObject(beam);
      tracers.dispose();
      smoke.dispose();
      flames.dispose();
      for (const { slug, mark } of rockets) {
        slug.removeFromParent();
        mark.removeFromParent();
      }
      [slugGeo, ringGeo, discGeo, slugMat, markMat].forEach((o) => o.dispose());
    },
  };
}
