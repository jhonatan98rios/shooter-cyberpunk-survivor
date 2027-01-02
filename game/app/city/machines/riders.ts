import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { runOverDamage, type Car } from "../cars/car";
import { DUST } from "../config/dust";
import { URUBU as U } from "../config/machines";
import { noiseSource, playSound } from "../core/audio";
import { createHighlight, materialsOf, type Highlight } from "../core/highlight";
import type { HitResult } from "../core/hits";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import { hasLineOfSight } from "../enemies/nav";
import { spawnPoint } from "../enemies/spawn";
import type { Mark } from "../player/optics";
import { createBikes } from "./bikes";
import { clash } from "./car-clash";
import { createHeadlight, flare } from "./headlight";
import { boxesOf, darkSpot, engineNote, layMotorcycle, loadMachine, type MachineOpts } from "./parts";
import { RiderBrain } from "./rider-brain";
import { RiderChase } from "./rider-chase";
import { RiderTurns } from "./rider-turns";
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

type View = { root: THREE.Group; body: THREE.Mesh; head: THREE.Mesh; lights: THREE.Object3D; rider: THREE.Object3D[]; look: number; glow: number }; // glow: 0..1, he warns
type Body = { root: THREE.Group; look: number }; // a rider without his motorcycle, around his middle
type Member = { brain: RiderBrain; view: View; sees: boolean; sightT: number; hitT: number; lostT: number; shot: boolean }; // shot: dead, and not by a car

export function createRiderSquad(opts: MachineOpts): Riders {
  const { world, rects, nav, target, hits, explode, onKill, shine } = opts;
  const models: THREE.Group[] = [];
  const highlights: Highlight[] = [];
  let members: Member[] = [];
  const turns = new RiderTurns();
  const chase = new RiderChase();
  const idle: View[] = [];
  let thrown: { flight: Thrown; body: Body }[] = [];
  const idleBodies: Body[] = [];
  const bikes = createBikes(opts);
  let made = 0;
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyGeo = boxesOf([U.body]);
  const headGeo = new THREE.SphereGeometry(U.head.radius, 8, 6);
  const spot = opts.liveShadows ? null : darkSpot(1.5, 3);

  const lights = createHeadlight(); // the warning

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

  // Off he goes, and the motorcycle falls without him. up: m/s
  function throwOff({ brain: b, view }: Member, shove: { x: number; z: number }, up?: number) {
    const i = idleBodies.findIndex((q) => q.look === view.look);
    const body = i < 0 ? makeBody(view.look) : idleBodies.splice(i, 1)[0];
    at.copy(middles[view.look]);
    at.z += U.middle;
    thrown.push({ body, flight: new Thrown(view.root.localToWorld(at), view.root.quaternion, b.velocity, shove, up) });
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
    return { root, body, head, lights: own, rider: ridersOf(copy), look: kind, glow: 0 };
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

  // Dead, but not by a car: he falls off, and his motorcycle stays for whoever takes it.
  function leaveBike(m: Member) {
    throwOff(m, { x: 0, z: 0 }, U.thrown.shotUp);
    bikes.drop(m.brain);
    remove(m);
    members.splice(members.indexOf(m), 1);
  }

  // By a bullet, a blast or a hack.
  function shoot(m: Member, amount: number, head: boolean) {
    const r = hurt(m, amount, head);
    if (r?.killed) m.shot = true;
    return r;
  }

  function sync({ brain: b, view: { root } }: Member, share: number) {
    layMotorcycle(root, b, share);
  }

  // His headlight says that he comes now.
  function warn({ brain: b, view }: Member, dt: number) {
    const F = U.flare;
    view.glow += (Number(b.warns) - view.glow) * Math.min(1, F.rate * dt);
    flare(view.lights, 1 + (F.lamp - 1) * view.glow, 1 + (F.beam - 1) * view.glow);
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

  // On foot.
  function runInto(m: Member) {
    const b = m.brain;
    const [dx, dz] = [target.position.x - b.x, target.position.z - b.z];
    if (Math.hypot(dx, dz) > U.hit.reach || Math.abs(opts.feet() - b.y) > U.hit.height) return;
    m.hitT = U.hit.again;
    const side = Math.sign(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) || 1; // he is thrown ahead and to the side he stood on
    const [fx, fz] = [Math.sin(b.yaw) + Math.cos(b.yaw) * side * 0.6, Math.cos(b.yaw) - Math.sin(b.yaw) * side * 0.6];
    const l = Math.hypot(fx, fz);
    thud();
    opts.ram(U.hit.onFoot * b.damage, { x: (fx / l) * U.hit.push, z: (fz / l) * U.hit.push });
    b.struck();
  }

  // He and the vehicle of the player touch: his attack, or the player ran him over.
  function meetCar(m: Member, car: Car, dt: number) {
    const b = m.brain;
    const c = clash(car, b, dt, b.mode === "flank");
    if (!c) return;
    const attacks = b.mode === "charge";
    if (c.kind === "attack") {
      if (m.hitT > 0) return;
      const { mass, jolt, arm } = U.ram;
      const j = Math.min(mass * c.speed, car.type.mass * jolt);
      car.hit({ x: car.x + (b.x - car.x) * arm, z: car.z + (b.z - car.z) * arm }, -c.out.x * j, -c.out.z * j);
      b.glance(c.out);
    } else {
      opts.collide(car, c.speed);
      if (hurt(m, c.kind === "kill" ? Infinity : runOverDamage(c.speed), false)?.killed) throwOff(m, car.shove(b));
      b.knockDown(car.shove(b)); // he who lives holds on to it
    }
    thud();
    at.set(b.x - c.out.x * U.radius, b.y + 0.7, b.z - c.out.z * U.radius);
    opts.onCover(at, look.set(c.out.x, 0, c.out.z)); // sparks
    if (c.kind !== "attack" && (!attacks || car.type.bike)) return; // off a motorcycle he falls, that is enough
    m.hitT = U.hit.again;
    opts.ram((car.type.bike ? U.hit.onBike : U.hit.damage) * b.damage, { x: 0, z: 0 });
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

  // The engines of the two nearest and first of all of whoever attacks, higher the faster they go and as they come closer.
  let engineT = 0;
  let last = new WeakMap<RiderBrain, number>();
  function engines(dt: number) {
    const E = U.engine;
    if ((engineT -= dt) > 0) return;
    engineT = E.every;
    const list = members.filter((m) => !m.brain.dead && !m.brain.down).map(({ brain: b }) => ({ b, far: Math.hypot(b.x - prey.x, b.z - prey.z) })).sort((p, q) => Number(q.b.warns) - Number(p.b.warns) || p.far - q.far).slice(0, 2);
    for (const { b, far } of list) {
      const closing = ((last.get(b) ?? far) - far) / E.every;
      last.set(b, far);
      if (far > E.far) continue;
      const pitch = (48 + b.speed * 4.2) * (1 + Math.max(-0.12, Math.min(0.12, closing / 180)));
      const warns = b.warns;
      engineNote(pitch * (warns ? U.flare.pitch : 1), E.gain * (warns ? U.flare.gain : 1) * Math.min(1, E.near / far), warns || b.mode === "charge" ? 1500 : 800);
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
    bikes.clear();
    turns.clear();
    chase.clear();
    last = new WeakMap();
  };

  return {
    async load(loader) {
      const [loaded] = await Promise.all([Promise.all(U.models.map((file) => loadMachine(loader, file, opts))), bikes.load(loader)]);
      models.push(...loaded);
      bikes.setModel(models[0]); // both ride the same one
      for (const m of models) {
        const box = new THREE.Box3();
        for (const o of ridersOf(m)) box.expandByObject(o);
        middles.push(box.getCenter(new THREE.Vector3()));
      }
      highlights.push(...models.map((m) => createHighlight(materialsOf(m), shine)));
    },
    spawn(boost) {
      if (!models.length) return;
      const m: Member = { brain: new RiderBrain(nav, place(), target.position, boost), view: idle.pop() ?? makeView(), sees: false, sightT: Math.random() * 0.2, hitT: 0, lostT: 0, shot: false };
      m.view.lights.visible = true;
      m.view.glow = 0;
      m.view.rider.forEach((o) => (o.visible = true));
      hits.addHitbox(m.view.body, { part: "body", applyDamage: (amount) => shoot(m, amount, false) });
      hits.addHitbox(m.view.head, { part: "head", applyDamage: (amount) => shoot(m, amount, true) });
      world.add(m.view.root);
      members.push(m);
      sync(m, 1);
    },
    update(dt) {
      track(dt);
      const fleet = opts.fleet();
      const others = members.filter((m) => !m.brain.dead).map((m) => m.brain);
      const seeing = new Set(members.filter((m) => m.sees).map((m) => m.brain));
      turns.update(dt, others, prey, (b) => seeing.has(b), target.alive, opts.driven() !== null);
      chase.update(dt, others, target.alive ? opts.driven() : null, (b) => seeing.has(b));
      for (const m of [...members]) {
        if (m.shot) {
          leaveBike(m);
          continue;
        }
        const b = m.brain;
        m.hitT -= dt;
        if (!b.dead) {
          m.lostT -= dt;
          if (!b.down && m.lostT <= 0 && (Math.hypot(b.x - prey.x, b.z - prey.z) > U.lost || (b.stuck > U.stuck && !m.sees))) {
            m.lostT = U.lostEvery;
            b.place(place(), prey);
          }
          if ((m.sightT -= dt) <= 0) {
            m.sightT = 0.2;
            m.sees = target.alive && hasLineOfSight({ x: b.x, z: b.z }, { x: chest.copy(target.position).x, z: chest.z }, rects, U.radius); // a dune does not stop a motorcycle
          }
        }
        b.update(dt, { prey, sees: m.sees && target.alive, others, rects, car: opts.driven() });
        if (!b.dead && !b.down) {
          const driven = opts.driven();
          if (driven && b.low && target.alive) meetCar(m, driven, dt);
          else if (!driven && target.alive && m.hitT <= 0) runInto(m);
          const crash = b.low && !b.dead && !b.down ? fleet.runOver(b, U.radius, dt, b.velocity, driven) : null;
          if (crash) {
            opts.collide(crash.car, crash.speed);
            if (hurt(m, crash.damage, false)?.killed) throwOff(m, crash.push);
            b.knockDown(crash.push); // he who lives holds on to it
          }
        }
        if (b.low && fleet.pushOut(b, U.radius) && !b.glancing) b.bump(); // one that falls does not go through them either
        if (!b.airborne) opts.dust?.trail(b, { x: b.x - Math.sin(b.yaw) * 0.7, z: b.z - Math.cos(b.yaw) * 0.7 }, DUST.bike);
        sync(m, Math.min(1, 9 * dt));
        warn(m, dt);
        if (!b.gone) continue;
        remove(m);
        members.splice(members.indexOf(m), 1);
        explode(at.set(b.x, b.y + 0.6, b.z), U.explosion);
      }
      fly(dt);
      bikes.update(dt);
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
      return [...two.map((v) => v.root), ...bikes.prewarm()].map((object) => ({ object })); // the bodies are drawn with the same materials
    },
    dispose() {
      clear();
      bikes.dispose();
      models.forEach(disposeObject);
      disposeObject(lights);
      if (spot) disposeObject(spot);
      [bodyGeo, headGeo, hitMat].forEach((o) => o.dispose());
    },
  };
}

