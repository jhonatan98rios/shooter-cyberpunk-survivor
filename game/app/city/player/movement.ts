import * as THREE from "three";
import { PLAYER } from "../config/player";
import { resolveCircle, roofUnder, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { Pushback } from "../core/pushback";
import type { MoveIntent } from "./input";
import { createJump } from "./jump";
import type { Carried } from "./surf";

// Walking and the super jump (jump.ts): move intent in, camera position out. Collision is a circle against
// the rectangles of buildings and fences (core/collision.ts); one with a roof he can reach holds him instead. Speeds are in config/player.ts.
// The intent is analog (a touch stick pushed halfway walks at half speed); it is capped at length 1
// so diagonal keys are not faster than straight ones.

const STEEPEST = 1.5; // m down per m forward, that he still walks down

export type Movement = {
  enter: (x: number, z: number, yaw: number) => void;
  update: (dt: number, intent: MoveIntent, dash?: { x: number; z: number } | null) => number; // dash: m he dashes now, in place of his own steps. Returns m/s he landed at, 0 if he did not
  carry: (by: Carried, dt: number) => void; // what he stands on took him along and turned his view. Every frame before update, 0 on the street; when he leaves it he keeps its speed
  jump: () => boolean; // false in the air
  pull: (by: { x: number; y: number; z: number }, dt: number) => void; // m a cable takes him now, in place of update
  perch: () => void; // he stands where the cable took him
  fling: (up: number) => void; // m/s: thrown up from there
  airborne: () => boolean;
  feet: () => number; // m, as high as they are: on the ground, in the air, on a car or on a roof
  teleport: (x: number, z: number) => void;
  nudge: (dx: number, dz: number) => void; // moves by a delta in 0.25 m steps with collision (tests)
  shove: (vx: number, vz: number) => void; // m/s: something threw him, he slides on top of his own steps
  position: () => [number, number];
  speed: () => number; // m/s covered on the ground lately: 0 when pushing against a wall
};

// speedScale multiplies both speeds (the player's attributes). pushOut: moves the point out of things that are not
// rectangles on the map (cars) and higher than `reach` m. eyeHeight: m over his feet, lower when he crouches.
// floor: m, what he stands on or falls onto there besides roofs, out of what is not higher than `reach`
export function createMovement(camera: THREE.PerspectiveCamera, rects: Rect[], speedScale: () => number = () => 1, pushOut: (p: { x: number; z: number }, radius: number, reach: number) => boolean = () => false, eyeHeight: () => number = () => PLAYER.eyeHeight, floor: (p: { x: number; z: number }, reach: number) => number = () => 0): Movement {
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let speed = 0;
  const push = new Pushback();
  const jump = createJump();
  const vel = { x: 0, z: 0 }; // m/s of his own steps: in the air it only changes slowly
  const ride = { x: 0, z: 0 }; // m/s of what he stands on
  // Into the air: what he stood on gives him its speed.
  const leap = () => {
    vel.x += ride.x;
    vel.z += ride.z;
    ride.x = ride.z = 0;
  };
  const stop = (x: number, z: number) => {
    speed = ride.x = ride.z = vel.x = vel.z = 0;
    push.stop();
    jump.reset(groundAt(x, z));
  };
  const clampSolid = () => {
    const p = { x: camera.position.x, z: camera.position.z };
    const pushed = pushOut(p, PLAYER.radius, jump.reach()); // walls last: a car never pushes him into one
    if (resolveCircle(p, PLAYER.radius, rects, jump.reach()) || pushed) {
      camera.position.x = p.x;
      camera.position.z = p.z;
    }
  };

  // In small steps, so that he does not come out on the other side of a fence.
  const glide = (dx: number, dz: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    for (let i = 0; i < n; i++) {
      camera.position.x += dx / n;
      camera.position.z += dz / n;
      clampSolid();
    }
  };

  return {
    enter(x, z, yaw) {
      camera.rotation.set(0, yaw, 0, "YXZ");
      stop(x, z);
      camera.position.set(x, jump.feet() + eyeHeight(), z);
    },
    update(dt, intent, dash) {
      const { x, z } = camera.position;
      dt = Math.min(dt, 0.05);
      const stood = !jump.airborne();
      const top = (intent.run ? PLAYER.runSpeed : PLAYER.walkSpeed) * speedScale();
      const { forward: f, strafe: s } = intent;
      const want = { x: 0, z: 0 };
      if (f || s) {
        const k = top / Math.max(1, Math.hypot(f, s));
        camera.updateMatrix();
        right.setFromMatrixColumn(camera.matrix, 0); // camera right, flat while there is no roll
        forward.crossVectors(camera.up, right); // flat forward, like PointerLockControls.moveForward
        want.x = (forward.x * f + right.x * s) * k;
        want.z = (forward.z * f + right.z * s) * k;
      }
      const turn = jump.airborne() ? 1 - Math.exp(-PLAYER.jump.control * dt) : 1;
      vel.x += (want.x - vel.x) * turn;
      vel.z += (want.z - vel.z) * turn;
      if (dash) glide(dash.x, dash.z);
      else {
        camera.position.x += vel.x * dt;
        camera.position.z += vel.z * dt;
      }
      push.step(camera.position, PLAYER.radius, rects, dt, jump.reach());
      clampSolid();
      const reach = jump.reach();
      // down a hill he keeps his feet on the ground, however fast he goes
      const downhill = jump.feet() <= groundAt(x, z) + 0.01 ? Math.hypot(camera.position.x - x, camera.position.z - z) * STEEPEST : 0;
      const landed = jump.update(dt, Math.max(floor(camera.position, reach), roofUnder(camera.position, PLAYER.radius, rects, reach)), PLAYER.jump.stick + downhill);
      camera.position.y = jump.feet() + eyeHeight();
      if (stood && jump.airborne()) leap(); // he walked off it, or it went away
      if (dt > 0) speed += (Math.hypot((camera.position.x - x) / dt + ride.x, (camera.position.z - z) / dt + ride.z) - speed) * (1 - Math.exp(-PLAYER.speedSmooth * dt));
      return landed;
    },
    carry(by, dt) {
      camera.position.x += by.x;
      camera.position.z += by.z;
      camera.rotation.y += by.turn; // yaw comes first in its order (YXZ): the view stays level
      clampSolid();
      if (dt > 0) Object.assign(ride, { x: by.x / dt, z: by.z / dt });
    },
    jump() {
      if (!jump.start()) return false;
      leap();
      return true;
    },
    pull(by, dt) {
      const { x, z } = camera.position;
      jump.hold(jump.feet() + by.y, groundAt(x, z)); // first: over the bonnet of a car
      glide(by.x, by.z);
      camera.position.y = jump.feet() + eyeHeight();
      if (dt <= 0) return;
      const v = Math.hypot(by.x, by.z) / dt;
      const k = v > 0 ? Math.min(1, PLAYER.hook.keep / v) / dt : 0;
      Object.assign(vel, { x: by.x * k, z: by.z * k });
      ride.x = ride.z = 0;
      speed += (Math.hypot(camera.position.x - x, camera.position.z - z) / dt - speed) * (1 - Math.exp(-PLAYER.speedSmooth * dt));
    },
    perch: jump.perch,
    fling: jump.fling,
    airborne: jump.airborne,
    feet: jump.feet,
    teleport(x, z) {
      stop(x, z);
      camera.position.set(x, jump.feet() + eyeHeight(), z);
      clampSolid();
    },
    nudge: glide,
    shove: (vx, vz) => push.add(vx, vz),
    position: () => [camera.position.x, camera.position.z],
    speed: () => speed,
  };
}
