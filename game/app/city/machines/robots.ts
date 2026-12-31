import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DUST } from "../config/dust";
import { ROBOT as R } from "../config/machines";
import { noiseSource, playSound } from "../core/audio";
import { groundAt } from "../core/ground";
import { createHighlight, materialsOf, type Highlight } from "../core/highlight";
import type { HitResult } from "../core/hits";
import { disposeObject, type WarmItem } from "../core/three-utils";
import type { Boost } from "../enemies/enemy";
import type { Point } from "../enemies/nav";
import { spawnPoint } from "../enemies/spawn";
import type { Mark } from "../player/optics";
import { boxesOf, darkSpot, layOnGround, loadMachine, ownEye, type MachineOpts } from "./parts";
import { RobotBrain } from "./robot-brain";
import { createShots } from "./shots";

// The robots in the scene: models, hitboxes, guns, sounds and their end. robot-brain.ts decides what each one does, the
// director when they come. Numbers: config/machines.ts.

export type Robots = {
  load: (loader: GLTFLoader) => Promise<void>;
  spawn: (boost: Boost, near?: Point) => void; // near: it comes from there and not from out of his sight
  update: (dt: number, turns: number) => void; // turns: how many may shoot at the same time
  alive: () => readonly RobotBrain[];
  shooting: () => number;
  marks: () => Mark[][]; // where to aim at each, the back first
  bodies: () => THREE.Object3D[];
  pushOut: (p: Point, radius: number, reach: number) => boolean;
  highlight: (k: number) => void;
  clear: () => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

const TOP = 1.3; // m: who is higher than this is over it

type View = { root: THREE.Group; turret: THREE.Object3D; body: THREE.Mesh; back: THREE.Mesh; eye: THREE.MeshBasicMaterial };
type Member = { brain: RobotBrain; view: View; sees: boolean; sightT: number; barrel: number; lostT: number };

export function createRobots(opts: MachineOpts): Robots {
  const { world, hits, rects, nav, target, explode, onKill, shine } = opts;
  let model: THREE.Group | null = null;
  let highlight: Highlight = () => {};
  let members: Member[] = [];
  const idle: View[] = [];
  const views: View[] = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyGeo = boxesOf(R.body);
  const backGeo = new THREE.BoxGeometry(...R.back.size);
  const spot = opts.liveShadows ? null : darkSpot(2.6, 2.9);
  const [calm, angry] = [new THREE.Color(...R.eye.calm), new THREE.Color(...R.eye.angry)];
  const shots = createShots(opts, R.tracer);
  const at = new THREE.Vector3();
  const look = new THREE.Vector3();

  function makeView(): View {
    const root = new THREE.Group();
    const copy = model!.clone(true);
    const eye = ownEye(copy, calm);
    const body = new THREE.Mesh(bodyGeo, hitMat);
    const back = new THREE.Mesh(backGeo, hitMat);
    back.position.set(...R.back.at);
    root.add(copy, body, back);
    if (spot) root.add(spot.clone());
    const view = { root, turret: copy.getObjectByName("Turret")!, body, back, eye };
    views.push(view);
    return view;
  }

  const place = () => spawnPoint(nav, target.position, target.facing(look), Math.floor(Math.random() * R.spawn.lanes), R.spawn, Math.random, rects);

  function hurt(m: Member, amount: number, weak: boolean): HitResult | null {
    if (m.brain.dead) return null;
    const killed = m.brain.takeDamage(amount * (weak ? R.weakMul : 1));
    if (killed) {
      remove(m);
      members = members.filter((o) => o !== m);
      explode(at.set(m.brain.x, groundAt(m.brain.x, m.brain.z) + 0.8, m.brain.z), R.explosion);
      onKill(R.xp);
    }
    return { head: weak, killed };
  }

  function remove(m: Member) {
    hits.removeHitbox(m.view.body);
    hits.removeHitbox(m.view.back);
    m.view.root.removeFromParent();
    idle.push(m.view);
  }

  function sync({ brain: b, view }: Member, share: number) {
    view.root.position.set(b.x, groundAt(b.x, b.z), b.z);
    layOnGround(view.root, b.x, b.z, b.yaw, 1, share);
    view.turret.rotation.y = b.turret - b.yaw;
    const w = b.gun.warmth;
    view.eye.color.lerpColors(calm, angry, w < 1 ? w * (0.75 + 0.25 * Math.sin(w * 40)) : 1);
    view.root.updateMatrixWorld();
  }

  const muzzle = (m: Member, i: number) => m.view.turret.localToWorld(at.fromArray(R.gun.muzzles[i]));

  // Three rising beeps: it is about to shoot.
  function beep(dist: number) {
    playSound(Math.min(0.12, 1.6 / (dist + 6)), 0.3, (a, out, t) => {
      const o = a.createOscillator();
      o.type = "square";
      [620, 760, 940].forEach((f, i) => o.frequency.setValueAtTime(f, t + i * 0.09));
      o.connect(out);
      o.start(t);
      o.stop(t + 0.28);
    });
  }

  // The tracks of the nearest one, in short pieces, so a pause silences them.
  let trackT = 0;
  function rattle(dt: number) {
    if ((trackT -= dt) > 0) return;
    trackT = 0.12;
    let near = Infinity;
    for (const { brain: b } of members) if (b.speed > 0.5) near = Math.min(near, Math.hypot(b.x - target.position.x, b.z - target.position.z));
    if (near > 45) return;
    playSound(0.06 * Math.min(1, 7 / near), 0.1, (a, out, t) => {
      const src = noiseSource(a, 0.1, 0.02);
      const bp = a.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 480 + Math.random() * 160;
      src.connect(bp).connect(out);
      src.start(t);
    });
  }

  const shooting = () => members.filter((m) => m.brain.gun.busy).length;
  const clear = () => {
    members.forEach(remove);
    members = [];
  };

  return {
    async load(loader) {
      const scene = await loadMachine(loader, R.model, opts);
      highlight = createHighlight(materialsOf(scene), shine);
      model = scene;
    },
    spawn(boost, near) {
      if (!model) return;
      const brain = new RobotBrain(nav, near ?? place(), target.position, boost);
      const m: Member = { brain, view: idle.pop() ?? makeView(), sees: false, sightT: Math.random() * R.sightEvery, barrel: 0, lostT: 0 };
      hits.addHitbox(m.view.body, { part: "body", applyDamage: (amount) => hurt(m, amount, false) });
      hits.addHitbox(m.view.back, { part: "head", applyDamage: (amount) => hurt(m, amount, true) });
      world.add(m.view.root);
      members.push(m);
      sync(m, 1);
    },
    update(dt, turns) {
      shots.update(dt);
      let holding = shooting();
      const others = members.map((m) => m.brain);
      const fleet = opts.fleet();
      for (const m of [...members]) {
        const b = m.brain;
        if (b.dead) continue; // the blast of another one
        m.lostT -= dt;
        if (m.lostT <= 0 && Math.hypot(b.x - target.position.x, b.z - target.position.z) > R.lost) {
          m.lostT = R.lostEvery;
          b.place(place());
        }
        if ((m.sightT -= dt) <= 0) {
          m.sightT = R.sightEvery;
          m.sees = target.alive && shots.clear(muzzle(m, 0));
        }
        const before = b.gun.busy;
        b.update(dt, { prey: target.position, sees: m.sees && target.alive, mayShoot: holding < turns, others, rects }, () => {
          shots.fire(muzzle(m, m.barrel++ % R.gun.muzzles.length), R.gun, b.damage);
        });
        if (b.gun.busy && !before) {
          holding++;
          beep(m.view.root.position.distanceTo(target.position));
        }
        const crash = fleet.runOver(b, R.radius, dt);
        if (crash) hurt(m, crash.damage, false);
        if (b.dead) continue;
        fleet.pushOut(b, R.radius);
        opts.dust?.trail(b, b, DUST.robot);
        sync(m, Math.min(1, 10 * dt));
      }
      rattle(dt);
    },
    alive: () => members.map((m) => m.brain),
    shooting,
    marks: () => members.map(({ view: v }) => [{ at: v.back, box: v.back, weak: true, behind: [v.body] }, { at: v.turret, box: v.body }]),
    bodies: () => members.map((m) => m.view.body),
    pushOut(p, radius, reach) {
      let hit = false;
      for (const { brain: b } of members) {
        const [dx, dz] = [p.x - b.x, p.z - b.z];
        const d = Math.hypot(dx, dz);
        const gap = R.radius + radius;
        if (d >= gap || d < 1e-6 || reach >= groundAt(b.x, b.z) + TOP) continue;
        p.x = b.x + (dx / d) * gap;
        p.z = b.z + (dz / d) * gap;
        hit = true;
      }
      return hit;
    },
    highlight: (k) => highlight(k),
    clear,
    prewarm() {
      if (!model) return [];
      const view = makeView();
      idle.push(view);
      return [{ object: view.root }, shots.prewarm()];
    },
    dispose() {
      clear();
      for (const v of views) v.eye.dispose();
      if (model) disposeObject(model);
      if (spot) disposeObject(spot);
      [bodyGeo, backGeo, hitMat].forEach((o) => o.dispose());
      shots.dispose();
    },
  };
}
