import * as THREE from "three";
import type { Drone, Drones } from "../air/drones";
import type { Car } from "../cars/car";
import type { Fleet } from "../cars/fleet";
import { PLAYER } from "../config/player";
import type { Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import type { HitResult, HitWorld } from "../core/hits";
import type { WarmItem } from "../core/three-utils";
import type { Cover } from "../cover/probe";
import { hasLineOfSight } from "../enemies/nav";
import { closestToAim } from "../hacks/aim";
import { createGrapple, type P3 } from "./grapple";
import { createHookFx, playHook } from "./hook-fx";
import type { Movement } from "./movement";

// The grapple hook: in the air he throws it at a person, a car or a drone, and it pulls him there. A person gets a
// kick, on a car he lands on the roof, a drone breaks and throws him up. grapple.ts has the pull.

type Target = { kind: "person"; body: THREE.Object3D } | { kind: "drone"; drone: Drone } | { kind: "car"; car: Car };

// charge: 0..1, 1 is ready. air: the jump button throws it now. aimed: it has something to hold on to
export type HookHud = { charge: number; air: boolean; aimed: boolean };

export type Hook = {
  begin: (owned: boolean) => void; // a new run
  press: () => boolean; // the jump key. False on his feet or without the implant: the key jumps
  update: (dt: number, free: boolean) => { x: number; z: number } | null; // every frame after the cars move, in place of movement.update when it gives the m it moved him. free: alive and on foot
  stop: () => void;
  hud: () => HookHud | null; // null: he has none
  prewarm: () => WarmItem[];
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  camera: THREE.Camera;
  movement: Movement;
  hits: HitWorld;
  rects: Rect[]; // buildings and fences: the cable does not go through them
  cover: Cover;
  fleet: Fleet;
  drones: Drones;
  people: () => THREE.Object3D[]; // the hitboxes of the living
  onHit: (r: HitResult[]) => void; // he hurt somebody
  onLand: () => void; // on a car
};

const LOOK_EVERY = 0.08; // s

export function createHook({ world, camera, movement, hits, rects, cover, fleet, drones, people, onHit, onLand }: Opts): Hook {
  const H = PLAYER.hook;
  const grapple = createGrapple();
  const fx = createHookFx(world);
  let owned = false;
  let target: Target | null = null; // it holds on to this
  let aimed: Target | null = null;
  let lookT = 0;

  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const to = new THREE.Vector3();

  const roofOf = (car: Car) => {
    const { top, z } = car.roof;
    return { ...car.toWorld({ x: 0, z }), y: fleet.ground(car) + top };
  };
  // Where the hook sticks.
  const spot = (t: Target): THREE.Vector3 => {
    if (t.kind === "person") return t.body.getWorldPosition(new THREE.Vector3());
    const p = t.kind === "car" ? roofOf(t.car) : t.drone.pilot;
    return new THREE.Vector3(p.x, p.y, p.z);
  };
  const there = (t: Target) => (t.kind === "person" ? !!hits.tagOf(t.body) : t.kind === "drone" ? drones.flying().includes(t.drone) : fleet.cars.includes(t.car));

  const clear = (at: THREE.Vector3) => {
    if (!hasLineOfSight(camera.position, at, rects)) return false;
    dir.copy(at).sub(camera.position);
    ray.far = dir.length() - 0.3;
    ray.set(camera.position, dir.normalize());
    return ray.intersectObjects(hits.solid, true).length === 0;
  };

  function look(): Target | null {
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    const far = (at: P3) => Math.hypot(at.x - camera.position.x, at.z - camera.position.z) >= H.nearest;
    const small = [
      ...people().map((body): Target => ({ kind: "person", body })),
      ...drones.flying().map((drone): Target => ({ kind: "drone", drone })),
    ]
      .map((t) => ({ t, at: spot(t) }))
      .filter(({ at }) => far(at));
    const near = (angle: number) => closestToAim(camera.position, ahead, small, (s) => s.at, H.range, angle)?.t ?? null;
    const car = cover(camera.position, to.copy(camera.position).addScaledVector(ahead, H.range))?.car;
    const onCar: Target | null = car && far(car.toWorld({ x: 0, z: 0 }) as P3) ? { kind: "car", car } : null;
    for (const t of [near(H.angleOverCar), onCar, near(H.angle)]) if (t && clear(spot(t))) return t;
    return null;
  }

  // Where his feet have to get.
  function goal(t: Target, from: P3): P3 {
    if (t.kind === "car") return roofOf(t.car);
    const at = spot(t);
    if (t.kind === "drone") return { x: at.x, y: Math.max(groundAt(at.x, at.z), at.y - H.under), z: at.z };
    const flat = Math.hypot(at.x - from.x, at.z - from.z);
    const k = flat > 0 ? Math.max(0, 1 - H.kick.gap / flat) : 0;
    return { x: from.x + (at.x - from.x) * k, y: groundAt(at.x, at.z) + H.kick.height, z: from.z + (at.z - from.z) * k };
  }

  function arrive(t: Target, by: P3) {
    playHook("hit");
    if (t.kind === "car") {
      movement.perch();
      return onLand();
    }
    const results: (HitResult | null | undefined)[] = [];
    if (t.kind === "drone") {
      results.push(hits.tagOf(t.drone.box)?.applyDamage(Infinity));
      movement.fling(H.leap);
    } else {
      const at = spot(t);
      const flat = Math.hypot(at.x - camera.position.x, at.z - camera.position.z) || 1;
      const push = { x: ((at.x - camera.position.x) / flat) * H.kick.push, z: ((at.z - camera.position.z) / flat) * H.kick.push };
      if (!push.x && !push.z) Object.assign(push, { x: by.x, z: by.z });
      for (const body of people()) {
        const p = spot({ kind: "person", body });
        if (Math.hypot(p.x - at.x, p.z - at.z) <= H.kick.radius) results.push(hits.tagOf(body)?.applyDamage(body === t.body ? H.kick.damage : 0, push));
      }
    }
    onHit(results.filter((r): r is HitResult => !!r));
  }

  function stop() {
    grapple.stop();
    target = null;
    fx.cable(null, camera);
  }

  return {
    begin(has) {
      owned = has;
      stop();
      grapple.reset();
      aimed = null;
      fx.mark(null, camera);
    },
    press() {
      if (!owned || !movement.airborne()) return false;
      if (target) return true;
      const t = grapple.charge() === 1 ? look() : null;
      if (t && grapple.start()) {
        target = t;
        aimed = null;
      }
      playHook(target ? "throw" : "none");
      return true;
    },
    update(dt, free) {
      if (!owned) return null;
      grapple.update(dt);
      if (target && (!free || !there(target))) stop();
      let moved: P3 | null = null;
      if (target) {
        const t = target;
        const from = { x: camera.position.x, y: movement.feet(), z: camera.position.z };
        const r = grapple.pull(dt, from, goal(t, from));
        if (r) {
          movement.pull(r.by, dt);
          moved = r.by;
          if (r.there) arrive(t, r.by);
        }
        if (!grapple.active()) stop();
      }
      if (!free || target || !movement.airborne() || grapple.charge() < 1) aimed = null;
      else if ((lookT -= dt) <= 0) {
        lookT = LOOK_EVERY;
        aimed = look();
      }
      if (aimed && !there(aimed)) aimed = null;
      fx.mark(aimed && spot(aimed), camera);
      fx.cable(target && spot(target), camera);
      return moved;
    },
    stop,
    hud: () => (owned ? { charge: Math.floor(grapple.charge() * 20) / 20, air: movement.airborne(), aimed: !!aimed } : null),
    prewarm: fx.prewarm,
    dispose: fx.dispose,
  };
}
