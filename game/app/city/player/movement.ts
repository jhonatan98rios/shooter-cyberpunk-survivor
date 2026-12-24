import * as THREE from "three";
import { PLAYER } from "../config/player";
import { resolveCircle, type Rect } from "../core/collision";
import { Pushback } from "../core/pushback";
import type { MoveIntent } from "./input";

// Walking on the ground plane: move intent in, camera position out. Collision is a circle against
// the rectangles of buildings and fences (core/collision.ts). Speeds are in config/player.ts.
// The intent is analog (a touch stick pushed halfway walks at half speed); it is capped at length 1
// so diagonal keys are not faster than straight ones.

export type Movement = {
  enter: (x: number, z: number, yaw: number) => void;
  update: (dt: number, intent: MoveIntent) => void;
  teleport: (x: number, z: number) => void;
  nudge: (dx: number, dz: number) => void; // moves by a delta in 0.25 m steps with collision (tests)
  shove: (vx: number, vz: number) => void; // m/s: something threw him, he slides on top of his own steps
  position: () => [number, number];
  speed: () => number; // m/s covered on the ground lately: 0 when pushing against a wall
};

// speedScale multiplies both speeds (the player's attributes). pushOut: moves the point out of things that are not
// rectangles on the map (cars). eyeHeight: m, lower when he crouches
export function createMovement(camera: THREE.PerspectiveCamera, rects: Rect[], speedScale: () => number = () => 1, pushOut: (p: { x: number; z: number }, radius: number) => boolean = () => false, eyeHeight: () => number = () => PLAYER.eyeHeight): Movement {
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let speed = 0;
  const push = new Pushback();
  const clampSolid = () => {
    const p = { x: camera.position.x, z: camera.position.z };
    const pushed = pushOut(p, PLAYER.radius); // walls last: a car never pushes him into one
    if (resolveCircle(p, PLAYER.radius, rects) || pushed) {
      camera.position.x = p.x;
      camera.position.z = p.z;
    }
  };

  return {
    enter(x, z, yaw) {
      camera.rotation.set(0, yaw, 0, "YXZ");
      camera.position.set(x, eyeHeight(), z);
      speed = 0;
      push.stop();
    },
    update(dt, intent) {
      const { x, z } = camera.position;
      dt = Math.min(dt, 0.05);
      const step = dt * (intent.run ? PLAYER.runSpeed : PLAYER.walkSpeed) * speedScale();
      const { forward: f, strafe: s } = intent;
      if (f || s) {
        const k = step / Math.max(1, Math.hypot(f, s));
        camera.updateMatrix();
        right.setFromMatrixColumn(camera.matrix, 0); // camera right, flat while there is no roll
        forward.crossVectors(camera.up, right); // flat forward, like PointerLockControls.moveForward
        camera.position.addScaledVector(forward, f * k).addScaledVector(right, s * k);
      }
      push.step(camera.position, PLAYER.radius, rects, dt);
      camera.position.y = eyeHeight();
      clampSolid();
      if (dt > 0) speed += (Math.hypot(camera.position.x - x, camera.position.z - z) / dt - speed) * (1 - Math.exp(-PLAYER.speedSmooth * dt));
    },
    teleport(x, z) {
      camera.position.set(x, eyeHeight(), z);
      clampSolid();
    },
    nudge(dx, dz) {
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25)); // small steps, like real frames
      for (let i = 0; i < n; i++) {
        camera.position.x += dx / n;
        camera.position.z += dz / n;
        clampSolid();
      }
    },
    shove: (vx, vz) => push.add(vx, vz),
    position: () => [camera.position.x, camera.position.z],
    speed: () => speed,
  };
}
