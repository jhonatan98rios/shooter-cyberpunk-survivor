import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DUST } from "../config/dust";
import { BOSS as B } from "../config/machines";
import { noiseSource, playSound } from "../core/audio";
import { groundAt } from "../core/ground";
import { createHighlight, materialsOf, type Highlight } from "../core/highlight";
import type { HitResult } from "../core/hits";
import { rand } from "../core/math";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import type { Point } from "../enemies/nav";
import { isInView } from "../enemies/spawn";
import { createPuffs, type PuffStyle } from "../fx/puffs";
import { createSmoke } from "../fx/smoke";
import type { Mark } from "../player/optics";
import { BossBrain, type BossEvents } from "./boss-brain";
import { boxesOf, darkSpot, layOnGround, loadMachine, ownEye, type MachineOpts } from "./parts";
import { createShots } from "./shots";

// The boss in the scene: its model, hitboxes, guns, smoke, noise, what it drives over and its end. boss-brain.ts decides
// what it does. There is one at most. Numbers: config/machines.ts.

export type BossHud = { name: string; hp: number; maxHp: number; incoming: boolean };

export type Boss = {
  load: (loader: GLTFLoader) => Promise<void>;
  send: (boost: Boost) => boolean; // it comes; false when it is there already or the model is not
  update: (dt: number, camera: THREE.Camera) => void;
  brain: () => BossBrain | null;
  hud: () => BossHud | null; // while it fights
  marks: () => Mark[][];
  pushOut: (p: Point, radius: number, reach: number) => boolean;
  floor: (p: Point, reach: number) => number; // m, its deck, for who gets that high; -Infinity elsewhere
  shake: (at: THREE.Vector3, out: THREE.Vector3) => void; // adds how far it moves the picture
  highlight: (k: number) => void;
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

type Extra = { call: (robots: number) => void; onDown: () => void }; // onDown: its end is over

const CHIMNEYS = [-0.54, 0.5, 1.53].flatMap((z) => [-1.03, 1.03].map((x) => [x, 8.6, z] as const));
const LIFTED = -0.12; // rad, the blade while it does not charge
const FLAME: PuffStyle = { life: [0.5, 1.1], size: [0.6, 1.7], rise: [2, 5], drift: 1.4 };
const FLAME_COLOR = new THREE.Color(4, 1.3, 0.3);
const SUNK = 0.3; // m its tracks press into the sand, so that no crest shows under them
const SINK = 5; // s its wreck takes to go under the sand

export function createBoss(opts: MachineOpts, { call, onDown }: Extra): Boss {
  const { world, hits, rects, bigNav, target, explode, onKill, shine } = opts;
  const root = new THREE.Group();
  let highlight: Highlight = () => {};
  let eye: THREE.MeshBasicMaterial | null = null;
  let blade: THREE.Object3D | null = null;
  let turrets: THREE.Object3D[] = []; // left, right, top
  let skin: { m: THREE.MeshStandardMaterial; own: THREE.Color }[] = [];
  let brain: BossBrain | null = null;
  let wreckT = 0; // s since its end; it lies there while > 0

  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const box = (list: Parameters<typeof boxesOf>[0]) => new THREE.Mesh(boxesOf(list), hitMat);
  const hull = box(B.hull);
  const weak = box([{ ...B.weak, at: [0, 0, 0] }]);
  weak.position.set(...B.weak.at);
  const cab = box([{ ...B.cab, at: [0, 0, 0] }]);
  cab.position.set(...B.cab.at);
  const shield = box([B.blade]);
  const guns = [box([B.turrets.side.box]), box([B.turrets.side.box]), box([B.turrets.top.box])];
  root.add(hull, weak, cab);
  const spot = opts.liveShadows ? null : darkSpot(17, 21);
  if (spot) {
    spot.position.y = SUNK + 0.06;
    root.add(spot);
  }
  const [calm, angry] = [new THREE.Color(...B.eye.calm), new THREE.Color(...B.eye.angry)];

  const shots = createShots(opts, B.tracer);
  const smoke = createSmoke(world, { count: opts.simpleMaterials ? 45 : 110, fog: true, tint: [0.1, 0.085, 0.085] });
  const flames = createPuffs(world, { count: 70, opacity: 0.85, glow: true });
  const at = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const look = new THREE.Vector3();

  // ---- Damage ----
  const body = {}; // the owner of its hitboxes
  function hurt(amount: number, mul: number, strong: boolean): HitResult | null {
    if (!brain?.fighting) return null;
    const killed = brain.takeDamage(amount * mul);
    if (killed) disarm();
    return { head: strong, killed };
  }
  function hurtGun(i: number, amount: number): HitResult | null {
    if (!brain?.fighting || brain.turrets[i].hp <= 0) return null;
    brain.takeDamage(amount * B.mul.turret);
    const broken = brain.hurtTurret(i, amount);
    if (broken) {
      hits.removeHitbox(guns[i]);
      explode(turrets[i].getWorldPosition(at).setY(at.y + 0.6), B.turretExplosion);
    }
    if (!brain.fighting) disarm();
    return { head: false, killed: broken || !brain.fighting };
  }
  function arm() {
    hits.addHitbox(hull, { part: "body", owner: body, applyDamage: (n) => hurt(n, B.mul.hull, false) });
    hits.addHitbox(weak, { part: "head", owner: body, applyDamage: (n) => hurt(n, B.mul.weak, true) });
    hits.addHitbox(cab, { part: "head", owner: body, applyDamage: (n) => hurt(n, B.mul.cab, true) });
    hits.addHitbox(shield, { part: "head", owner: body, applyDamage: () => null });
    guns.forEach((g, i) => hits.addHitbox(g, { part: "body", owner: g, applyDamage: (n) => hurtGun(i, n) }));
  }
  const disarm = () => [hull, weak, cab, shield, ...guns].forEach(hits.removeHitbox);

  // ---- Sound ----
  const dist = () => (brain ? Math.hypot(brain.x - target.position.x, brain.z - target.position.z) : Infinity);
  let engineT = 0;
  // In short pieces as time passes, so a pause silences it.
  function engine(dt: number) {
    const E = B.engine;
    if (!brain?.fighting || (engineT -= dt) > 0) return;
    engineT = E.every;
    const far = dist();
    if (far > E.far) return;
    const push = Math.abs(brain.speed) / B.charge.speed + (brain.phase === "windup" ? 0.7 : 0);
    playSound(E.gain * Math.min(1, E.near / far), E.every * 1.9, (a, out, t) => {
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 160 + 500 * push;
      lp.connect(out);
      for (const k of [1, 1.51]) {
        const o = a.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = (31 + 26 * push + Math.random() * 3) * k;
        o.connect(lp);
        o.start(t);
        o.stop(t + E.every * 1.9);
      }
      const tracks = noiseSource(a, 0.12, 0.03); // the links of the tracks
      const bp = a.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 260 + Math.random() * 120;
      tracks.connect(bp).connect(out);
      tracks.start(t);
    });
  }
  // A horn and the engine that screams: get out of its way.
  function roar() {
    playSound(Math.min(0.6, 26 / (dist() + 26)), B.charge.windup, (a, out, t) => {
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.linearRampToValueAtTime(1500, t + B.charge.windup);
      lp.connect(out);
      for (const f of [58, 87, 92]) {
        const o = a.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f, t);
        o.frequency.linearRampToValueAtTime(f * 1.7, t + B.charge.windup);
        o.connect(lp);
        o.start(t);
        o.stop(t + B.charge.windup);
      }
    });
  }
  function slam() {
    playSound(Math.min(0.7, 24 / (dist() + 20)), 0.9, (a, out, t) => {
      const o = a.createOscillator();
      o.frequency.setValueAtTime(75, t);
      o.frequency.exponentialRampToValueAtTime(24, t + 0.7);
      o.connect(out);
      o.start(t);
      o.stop(t + 0.9);
      const src = noiseSource(a, 0.7, 0.14);
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 700;
      src.connect(lp).connect(out);
      src.start(t);
    });
  }
  // The barrels of a side gun spin up.
  function whine(far: number) {
    playSound(Math.min(0.16, 5 / (far + 10)), B.turrets.side.aim, (a, out, t) => {
      const o = a.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(980, t + B.turrets.side.aim);
      o.connect(out);
      o.start(t);
      o.stop(t + B.turrets.side.aim);
    });
  }

  // ---- What it does ----
  let jolt = 0; // 0..1, fades out: the ground shakes
  const muzzle = (i: number, out: THREE.Vector3) => turrets[i].localToWorld(out.fromArray(B.turrets[brain!.turrets[i].kind].muzzle));
  const events: BossEvents = {
    shoot(i) {
      const kind = brain!.turrets[i].kind;
      shots.fire(muzzle(i, at), { ...B.turrets[kind], heavy: kind === "top" }, brain!.damage);
    },
    roar,
    crash() {
      jolt = 1;
      slam();
      opts.dust?.burst(brain!.toWorld({ x: 0, z: B.front }), 6, 14, 6);
    },
    rage: roar,
    call,
    burst(last) {
      if (!last) {
        jolt = Math.max(jolt, 0.5);
        root.localToWorld(at.set(rand(-6, 6), rand(1.5, 7), rand(-7, 7)));
        return explode(at, B.end.small);
      }
      jolt = 1;
      explode(root.localToWorld(at.set(0, 3, 0)), B.end.big);
      slam();
      opts.dust?.burst(brain!, 7, 22, 9);
      for (const { m } of skin) m.color.multiplyScalar(0.16);
      wreckT = 1e-6;
      onKill(B.xp);
      onDown();
    },
  };

  let ramT = 0;
  // Whoever is in its way: the player, the car he drives, the ones that stand around.
  function driveOver(dt: number) {
    const b = brain!;
    ramT -= dt;
    const moving = Math.abs(b.speed) > 1;
    const driven = opts.driven();
    if (!driven && moving && target.alive && ramT <= 0 && opts.feet() < groundAt(b.x, b.z) + B.deck) {
      const l = b.touches(target.position, 0.7);
      if (l) {
        const front = b.phase === "charge" && l.z > 4;
        const kind = front ? B.ram : B.tracks;
        ramT = kind.again;
        const side = Math.sign(l.x) || 1;
        const to = b.toWorld(front ? { x: side * 1.6, z: 0.7 } : l.z > B.front - 1 ? { x: 0, z: 1 } : { x: side, z: 0 });
        const [dx, dz] = [to.x - b.x, to.z - b.z];
        const len = Math.hypot(dx, dz);
        if (front) slam();
        opts.ram(kind.damage * b.damage, { x: (dx / len) * kind.push, z: (dz / len) * kind.push });
      }
    }
    for (const car of opts.fleet().cars) {
      const l = b.touches(car, 1.6);
      if (!l) continue;
      const out = { x: car.x, z: car.z };
      b.pushOut(out, 1.6);
      const l2 = b.toLocal(out);
      const away = b.toWorld({ x: (l2.x - l.x) * 3 + l.x, z: (l2.z - l.z) * 3 + l.z });
      Object.assign(car, { x: out.x, z: out.z });
      car.vx = Math.sin(b.yaw) * b.speed + (away.x - out.x);
      car.vz = Math.cos(b.yaw) * b.speed + (away.z - out.z);
      if (!moving) continue;
      if (car === driven) car.takeDamage(car.type.health * B.car * dt * (b.phase === "charge" ? 4 : 1));
      else if (b.phase === "charge") car.takeDamage(car.hp);
    }
  }

  let puffT = 0;
  function fume(dt: number) {
    if ((puffT -= dt) > 0) return;
    const b = brain!;
    if (wreckT > 0) {
      if (wreckT > B.wreck) return;
      puffT = 0.05;
      flames.add(root.localToWorld(at.set(rand(-5, 5), rand(1, 6), rand(-6, 6))), FLAME, FLAME_COLOR);
      if (Math.random() < 0.5) puff(root.localToWorld(at.set(rand(-4, 4), 6, rand(-5, 5))), 4.5, 0.75);
      return;
    }
    const hard = b.phase === "windup" || b.phase === "charge";
    puffT = (hard ? 0.045 : b.raging ? 0.09 : 0.16) * (opts.simpleMaterials ? 2 : 1);
    puff(root.localToWorld(at.fromArray(CHIMNEYS[Math.floor(Math.random() * CHIMNEYS.length)])), hard ? 3.4 : 2.3, b.raging ? 0.8 : 0.55);
    b.turrets.forEach((t, i) => {
      if (t.hp <= 0 && Math.random() < 0.25) puff(turrets[i].getWorldPosition(at), 1.6, 0.7);
    });
    if (b.raging && Math.random() < 0.4) flames.add(root.localToWorld(at.set(rand(-1.8, 1.8), 5.4, -6.6)), FLAME, FLAME_COLOR);
  }
  const puff = (from: THREE.Vector3, size: number, opacity: number) =>
    smoke.add({ at: from, vel: vel.set(rand(-0.6, 0.6), rand(3, 5.5), rand(1, 3)), drag: 0.5, size: [size * 0.25, size], life: rand(1.8, 3.6), shade: rand(0.6, 1.3), opacity });

  function pose(share: number) {
    const b = brain!;
    root.position.set(b.x, groundAt(b.x, b.z) - SUNK - Math.max(0, wreckT - B.wreck) * (12 / SINK), b.z);
    layOnGround(root, b.x, b.z, b.yaw, 6, share);
    if (blade) blade.rotation.x = LIFTED * (1 - b.blade);
    b.turrets.forEach((t, i) => turrets[i].rotation.set(t.hp > 0 && b.fighting ? 0 : 0.4, t.yaw - b.yaw, 0, "YXZ"));
    const warn = Math.max(b.phase === "windup" || b.phase === "charge" ? 1 : 0, ...b.turrets.map((t) => t.gun.warmth));
    if (wreckT > 0) eye?.color.setScalar(0);
    else eye?.color.lerpColors(calm, angry, warn);
    root.updateMatrixWorld();
  }

  // Far from him, on open ground, and out of his sight if there is such a place.
  function place(): Point {
    const me = target.position;
    const [near, far] = B.arrival.dist;
    const off = (n: Point) => Math.hypot(n.x - me.x, n.z - me.z);
    const facing = target.facing(look);
    const seen = (n: Point) => isInView({ x: n.x, z: n.z, y: groundAt(n.x, n.z) + 9 }, me, facing, Math.PI / 3, rects);
    // the best ones first, those as good as each other in any order
    const rank = (n: Point) => (off(n) < near ? 3 : off(n) > far ? 2 : seen(n) ? 1 : 0) + Math.random() * 0.9;
    const all = bigNav.nodes.map((n) => ({ n, rank: rank(n) })).sort((a, b) => a.rank - b.rank);
    // a way takes some ms to find: only until one will do
    return (all.slice(0, 12).find(({ n }) => bigNav.pathLength(me, n) < far * 2.5) ?? all[0]).n;
  }

  let sightT = 0;
  let sees = [false, false, false];
  const busy = [false, false, false];

  function clear() {
    disarm();
    brain = null;
    wreckT = 0;
    jolt = 0;
    root.removeFromParent();
    smoke.clear();
    flames.clear();
  }

  return {
    async load(loader) {
      const scene = await loadMachine(loader, B.model, opts);
      highlight = createHighlight(materialsOf(scene), shine);
      eye = ownEye(scene, calm);
      skin = materialsOf(scene).filter((m): m is THREE.MeshStandardMaterial => m !== eye && "color" in m).filter((m, i, l) => l.indexOf(m) === i).map((m) => ({ m, own: m.color.clone() }));
      blade = scene.getObjectByName("Blade")!;
      turrets = ["Turret_L", "Turret_R", "Turret_Top"].map((n) => scene.getObjectByName(n)!);
      blade.add(shield);
      turrets.forEach((t, i) => t.add(guns[i]));
      root.add(scene);
    },
    send(boost) {
      if (!blade || brain?.fighting) return false;
      clear();
      for (const { m, own } of skin) m.color.copy(own);
      brain = new BossBrain(bigNav, place(), target.position, boost);
      sees = [false, false, false];
      arm();
      world.add(root);
      pose(1);
      return true;
    },
    update(dt, camera) {
      shots.update(dt);
      smoke.update(dt, camera);
      flames.update(dt);
      jolt = Math.max(0, jolt - dt * 1.4);
      const b = brain;
      if (!b) return;
      if (wreckT > 0) {
        wreckT += dt;
        if (wreckT > B.wreck + SINK) return clear();
        fume(dt);
        return pose(0);
      }
      if ((sightT -= dt) <= 0) {
        sightT = B.sightEvery;
        sees = b.turrets.map((t, i) => t.hp > 0 && target.alive && b.fighting && shots.clear(muzzle(i, at)));
      }
      b.update(dt, { prey: target.position, alive: target.alive, sees, rects }, events);
      b.turrets.forEach((t, i) => {
        if (t.gun.busy && !busy[i] && t.kind === "side") whine(dist());
        busy[i] = t.gun.busy;
      });
      if (b.fighting) driveOver(dt);
      pose(Math.min(1, 4 * dt));
      for (const side of [-1, 1]) opts.dust?.trail(guns[side < 0 ? 0 : 1], b.toWorld({ x: side * 4.6, z: -4.5 }), DUST.boss);
      if (b.phase === "charge") opts.dust?.trail(shield, b.toWorld({ x: rand(-6, 6), z: B.front }), DUST.boss);
      fume(dt);
      engine(dt);
    },
    brain: () => brain,
    hud: () => (brain?.fighting ? { name: B.name, hp: Math.ceil(brain.hp), maxHp: Math.ceil(brain.maxHp), incoming: brain.phase === "arriving" } : null),
    marks() {
      if (!brain?.fighting) return [];
      const all = [hull, weak, cab, shield, ...guns];
      const mark = (m: THREE.Mesh, strong = false): Mark => ({ at: m, box: m, weak: strong, behind: all.filter((o) => o !== m) });
      return [[mark(weak, true), mark(cab, true), ...brain.turrets.flatMap((t, i) => (t.hp > 0 ? [mark(guns[i])] : [])), { at: cab, box: hull }]];
    },
    pushOut: (p, radius, reach) => !!brain && wreckT <= B.wreck && reach < groundAt(brain.x, brain.z) + B.deck && brain.pushOut(p, radius),
    floor(p, reach) {
      if (!brain || wreckT > B.wreck) return -Infinity;
      const top = groundAt(brain.x, brain.z) + B.deck;
      return reach >= top && brain.touches(p, 0) ? top : -Infinity;
    },
    shake(from, out) {
      if (!brain) return;
      const S = B.shake;
      const near = Math.max(0, 1 - Math.hypot(from.x - brain.x, from.z - brain.z) / S.reach);
      const speed = brain.fighting ? Math.min(1, Math.abs(brain.speed) / B.charge.speed) : 0;
      const size = near * (S.size * Math.min(1, speed * 3) + S.charge * speed) + jolt * jolt * 0.45 * Math.max(0.2, near);
      if (size > 0) out.add(at.set(rand(-size, size), rand(-size, size), rand(-size, size)));
    },
    highlight: (k) => highlight(k),
    clear,
    prewarm: () => (blade ? [{ object: root.clone() }, shots.prewarm(), smoke.prewarm()] : []),
    dispose() {
      clear();
      eye?.dispose();
      disposeObject(root);
      hitMat.dispose();
      shots.dispose();
      smoke.dispose();
      flames.dispose();
    },
  };
}
