import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DUST } from "../config/dust";
import { URUBU as U } from "../config/machines";
import { noiseSource, playSound } from "../core/audio";
import { groundAt } from "../core/ground";
import { createHighlight, materialsOf, type Highlight } from "../core/highlight";
import type { HitResult } from "../core/hits";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import { hasLineOfSight } from "../enemies/nav";
import { spawnPoint } from "../enemies/spawn";
import type { Mark } from "../player/optics";
import { boxesOf, darkSpot, loadMachine, type MachineOpts } from "./parts";
import { RiderBrain } from "./rider-brain";
import { Thrown } from "./thrown";

// The Urubus who come for the player: models, hitboxes, lights, engines and what happens when they hit him. rider-brain.ts
// rides them, the director says when they come. The packs outside the line are in maps/desert/riders.ts. Numbers: config/machines.ts.

export type Riders = {
  load: (loader: GLTFLoader) => Promise<void>;
  spawn: (boost: Boost) => void;
  update: (dt: number) => void;
  alive: () => RiderBrain[];
  marks: () => Mark[][];
  bodies: () => THREE.Object3D[];
  highlight: (k: number) => void;
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

const LIGHT = { front: { y: 0.98, z: 0.67, size: 0.13, color: 0xfff0c8, gain: 4 }, back: { y: 0.87, z: -0.96, size: 0.07, color: 0xff1a10, gain: 2.5 } };
const BEAM = { length: 11, radius: 2.4, opacity: 0.07, color: 0xffe2b0 };

type View = { root: THREE.Group; body: THREE.Mesh; head: THREE.Mesh; lights: THREE.Object3D; rider: THREE.Object3D[]; look: number };
type Body = { root: THREE.Group; look: number }; // a rider without his motorcycle, around his middle
type Member = { brain: RiderBrain; view: View; sees: boolean; sightT: number; hitT: number; lostT: number };

export function createRiderSquad(opts: MachineOpts): Riders {
  const { world, rects, nav, target, hits, explode, onKill, shine } = opts;
  const models: THREE.Group[] = [];
  const highlights: Highlight[] = [];
  let members: Member[] = [];
  const idle: View[] = [];
  let thrown: { flight: Thrown; body: Body }[] = [];
  const idleBodies: Body[] = [];
  let made = 0;
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyGeo = boxesOf([U.body]);
  const headGeo = new THREE.SphereGeometry(U.head.radius, 8, 6);
  const spot = opts.liveShadows ? null : darkSpot(1.5, 3);

  // The headlight is the warning: a bright lamp and a cone of dust in front of it.
  const lights = new THREE.Group();
  for (const { y, z, size, color, gain } of [LIGHT.front, LIGHT.back]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), toneMapped: false, fog: false }));
    lamp.position.set(0, y, z);
    lights.add(lamp);
  }
  const beamGeo = new THREE.ConeGeometry(1, 1, 16, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2); // from its tip along +Z
  const reach = beamGeo.getAttribute("position");
  beamGeo.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: reach.count }, (_, i) => Array(3).fill(1 - reach.getZ(i))).flat(), 3));
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: BEAM.color, vertexColors: true, transparent: true, opacity: BEAM.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.set(0, LIGHT.front.y, LIGHT.front.z);
  beam.rotation.x = 0.06;
  beam.scale.set(BEAM.radius, BEAM.radius, BEAM.length);
  lights.add(beam);

  const prey = { x: 0, z: 0, vx: 0, vz: 0 };
  const chest = new THREE.Vector3();
  const at = new THREE.Vector3();
  const look = new THREE.Vector3();
  const middles: THREE.Vector3[] = []; // of the riders, in their models

  const isRider = (o: THREE.Object3D) => o instanceof THREE.Mesh && (o.material as THREE.Material).name !== U.bike;
  const ridersOf = (root: THREE.Object3D) => {
    const found: THREE.Object3D[] = [];
    root.traverse((o) => isRider(o) && found.push(o));
    return found;
  };

  function makeBody(kind: number): Body {
    const root = new THREE.Group();
    const copy = models[kind].clone(true);
    copy.traverse((o) => {
      o.raycast = () => {};
      if (o instanceof THREE.Mesh) o.visible = isRider(o);
    });
    copy.position.sub(middles[kind]);
    root.add(copy);
    return { root, look: kind };
  }

  // Off he goes, and the motorcycle falls without him.
  function throwOff({ brain: b, view }: Member, shove: { x: number; z: number }) {
    const i = idleBodies.findIndex((q) => q.look === view.look);
    const body = i < 0 ? makeBody(view.look) : idleBodies.splice(i, 1)[0];
    at.copy(middles[view.look]);
    at.z += U.middle;
    thrown.push({ body, flight: new Thrown(view.root.localToWorld(at), view.root.quaternion, b.velocity, shove) });
    view.rider.forEach((o) => (o.visible = false));
    world.add(body.root);
  }

  function fly(dt: number) {
    for (const one of [...thrown]) {
      const { flight: f, body } = one;
      const landings = f.landings;
      f.update(dt, rects);
      if (!f.rests) opts.fleet().pushOut(f, U.thrown.radius, 0, f.y); // over the ones lower than his middle
      if (f.landings > landings && landings === 0) {
        opts.dust?.burst(f, 1, 6, 2);
        thud(Math.min(1, 12 / (1 + Math.hypot(f.x - prey.x, f.z - prey.z))));
      }
      body.root.position.set(f.x, f.y, f.z);
      body.root.quaternion.copy(f.rotation);
      if (!f.gone) continue;
      body.root.removeFromParent();
      idleBodies.push(body);
      thrown.splice(thrown.indexOf(one), 1);
    }
  }

  function makeView(): View {
    const root = new THREE.Group();
    root.rotation.order = "YXZ";
    const kind = made++ % models.length;
    const copy = models[kind].clone(true);
    copy.position.z += U.middle;
    const body = new THREE.Mesh(bodyGeo, hitMat);
    const head = new THREE.Mesh(headGeo, hitMat);
    head.position.set(...U.head.at);
    const own = lights.clone(true);
    root.add(copy, body, head, own);
    if (spot) root.add(spot.clone());
    root.traverse((o) => {
      if (o !== body && o !== head) o.raycast = () => {};
    });
    return { root, body, head, lights: own, rider: ridersOf(copy), look: kind };
  }

  const place = () => spawnPoint(nav, target.position, target.facing(look), Math.floor(Math.random() * U.spawn.lanes), U.spawn, Math.random, rects);
  const disarm = (m: Member) => {
    hits.removeHitbox(m.view.body);
    hits.removeHitbox(m.view.head);
  };

  function hurt(m: Member, amount: number, head: boolean): HitResult | null {
    if (m.brain.dead) return null;
    const killed = m.brain.takeDamage(amount * (head ? U.headMul : 1));
    if (killed) {
      disarm(m); // it tips over and blows up a moment later
      m.view.lights.visible = false;
      onKill(U.xp);
    }
    return { head, killed };
  }

  function remove(m: Member) {
    disarm(m);
    m.view.root.removeFromParent();
    idle.push(m.view);
  }

  function sync({ brain: b, view: { root } }: Member, share: number) {
    const [dx, dz] = [(Math.sin(b.yaw) * U.axles) / 2, (Math.cos(b.yaw) * U.axles) / 2];
    const [ahead, behind] = [groundAt(b.x + dx, b.z + dz), groundAt(b.x - dx, b.z - dz)];
    // on its side it lies along the slope
    const across = b.lying && Math.atan2(groundAt(b.x + dz, b.z - dx) - groundAt(b.x - dz, b.z + dx), U.axles);
    const pitch = b.airborne ? root.rotation.x : -Math.atan2(ahead - behind, U.axles);
    root.position.set(b.x, (b.airborne ? b.y : (ahead + behind) / 2) + b.lying * U.fall.lying, b.z);
    root.rotation.set(root.rotation.x + (pitch - root.rotation.x) * share, b.yaw, across * b.lying - b.lean);
    root.updateMatrixWorld();
  }

  // Where he is and how fast he goes, on foot or in a car.
  function track(dt: number) {
    const { x, z } = target.position;
    const v = [(x - prey.x) / dt, (z - prey.z) / dt];
    if (Math.hypot(...v) < 60) {
      const k = 1 - Math.exp(-8 * dt);
      prey.vx += (v[0] - prey.vx) * k;
      prey.vz += (v[1] - prey.vz) * k;
    }
    Object.assign(prey, { x, z });
  }

  function runInto(m: Member) {
    const b = m.brain;
    const [dx, dz] = [target.position.x - b.x, target.position.z - b.z];
    const inCar = opts.driven() !== null;
    if (Math.hypot(dx, dz) > U.hit.reach + (inCar ? 1.6 : 0) || Math.abs(opts.feet() - b.y) > U.hit.height) return;
    m.hitT = U.hit.again;
    const side = Math.sign(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) || 1; // he is thrown ahead and to the side he stood on
    const [fx, fz] = [Math.sin(b.yaw) + Math.cos(b.yaw) * side * 0.6, Math.cos(b.yaw) - Math.sin(b.yaw) * side * 0.6];
    const l = Math.hypot(fx, fz);
    thud();
    opts.ram(U.hit.damage * b.damage, { x: (fx / l) * U.hit.push, z: (fz / l) * U.hit.push });
    b.struck();
  }

  function thud(near = 1) {
    playSound(0.4 * near, 0.25, (a, out, t) => {
      const o = a.createOscillator();
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
      o.connect(out);
      o.start(t);
      o.stop(t + 0.25);
      const src = noiseSource(a, 0.15, 0.03);
      src.connect(out);
      src.start(t);
    });
  }

  // The engines of the two nearest, higher the faster they go and as they come closer. In short pieces, so a pause silences them.
  let engineT = 0;
  let last = new WeakMap<RiderBrain, number>();
  function engines(dt: number) {
    const E = U.engine;
    if ((engineT -= dt) > 0) return;
    engineT = E.every;
    const list = members.filter((m) => !m.brain.dead && !m.brain.down).map(({ brain: b }) => ({ b, far: Math.hypot(b.x - prey.x, b.z - prey.z) })).sort((p, q) => p.far - q.far).slice(0, 2);
    for (const { b, far } of list) {
      const closing = ((last.get(b) ?? far) - far) / E.every;
      last.set(b, far);
      if (far > E.far) continue;
      const pitch = (48 + b.speed * 4.2) * (1 + Math.max(-0.12, Math.min(0.12, closing / 180)));
      playSound(E.gain * Math.min(1, E.near / far), E.every * 1.7, (a, out, t) => {
        const o = a.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = pitch + Math.random() * 5;
        const lp = a.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = b.mode === "charge" ? 1500 : 800;
        o.connect(lp).connect(out);
        o.start(t);
        o.stop(t + E.every * 1.7);
      });
    }
  }

  const clear = () => {
    members.forEach(remove);
    members = [];
    for (const { body } of thrown) {
      body.root.removeFromParent();
      idleBodies.push(body);
    }
    thrown = [];
    last = new WeakMap();
  };

  return {
    async load(loader) {
      models.push(...(await Promise.all(U.models.map((file) => loadMachine(loader, file, opts)))));
      for (const m of models) {
        const box = new THREE.Box3();
        for (const o of ridersOf(m)) box.expandByObject(o);
        middles.push(box.getCenter(new THREE.Vector3()));
      }
      highlights.push(...models.map((m) => createHighlight(materialsOf(m), shine)));
    },
    spawn(boost) {
      if (!models.length) return;
      const m: Member = { brain: new RiderBrain(nav, place(), target.position, boost), view: idle.pop() ?? makeView(), sees: false, sightT: Math.random() * 0.2, hitT: 0, lostT: 0 };
      m.view.lights.visible = true;
      m.view.rider.forEach((o) => (o.visible = true));
      hits.addHitbox(m.view.body, { part: "body", applyDamage: (amount) => hurt(m, amount, false) });
      hits.addHitbox(m.view.head, { part: "head", applyDamage: (amount) => hurt(m, amount, true) });
      world.add(m.view.root);
      members.push(m);
      sync(m, 1);
    },
    update(dt) {
      track(dt);
      const fleet = opts.fleet();
      const others = members.filter((m) => !m.brain.dead).map((m) => m.brain);
      for (const m of [...members]) {
        const b = m.brain;
        m.hitT -= dt;
        if (!b.dead) {
          m.lostT -= dt;
          if (!b.down && m.lostT <= 0 && Math.hypot(b.x - prey.x, b.z - prey.z) > U.lost) {
            m.lostT = U.lostEvery;
            b.place(place(), prey);
          }
          if ((m.sightT -= dt) <= 0) {
            m.sightT = 0.2;
            m.sees = target.alive && hasLineOfSight({ x: b.x, z: b.z }, { x: chest.copy(target.position).x, z: chest.z }, rects, U.radius); // a dune does not stop a motorcycle
          }
        }
        b.update(dt, { prey, sees: m.sees && target.alive, others, rects });
        if (!b.dead && !b.down) {
          if (target.alive && m.hitT <= 0) runInto(m);
          const crash = b.low ? fleet.runOver(b, U.radius, dt, b.velocity) : null;
          if (crash) {
            if (hurt(m, crash.damage, false)?.killed) throwOff(m, crash.push);
            b.knockDown(crash.push); // he who lives holds on to it
          }
        }
        if (b.low && fleet.pushOut(b, U.radius)) b.bump(); // one that falls does not go through them either
        if (!b.airborne) opts.dust?.trail(b, { x: b.x - Math.sin(b.yaw) * 0.7, z: b.z - Math.cos(b.yaw) * 0.7 }, DUST.bike);
        sync(m, Math.min(1, 9 * dt));
        if (!b.gone) continue;
        remove(m);
        members.splice(members.indexOf(m), 1);
        explode(at.set(b.x, b.y + 0.6, b.z), U.explosion);
      }
      fly(dt);
      engines(dt);
    },
    alive: () => members.filter((m) => !m.brain.dead).map((m) => m.brain),
    marks: () => members.filter((m) => !m.brain.dead).map(({ view: v }) => [{ at: v.head, box: v.head, weak: true }, { at: v.head, box: v.body }]),
    bodies: () => members.filter((m) => !m.brain.dead).map((m) => m.view.head),
    highlight: (k) => highlights.forEach((h) => h(k)),
    clear,
    prewarm() {
      if (!models.length) return [];
      const two = models.map(makeView);
      idle.push(...two);
      idleBodies.push(...models.map((_, kind) => makeBody(kind)));
      return two.map((v) => ({ object: v.root })); // the bodies are drawn with the same materials
    },
    dispose() {
      clear();
      models.forEach(disposeObject);
      disposeObject(lights);
      if (spot) disposeObject(spot);
      [bodyGeo, headGeo, hitMat].forEach((o) => o.dispose());
    },
  };
}

