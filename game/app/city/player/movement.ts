import type * as THREE from "three";
import type { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { PLAYER } from "../config/player";
import { resolveCircle, type Rect } from "../core/collision";
import type { MoveIntent } from "./input";

// Walking on the ground plane: WASD intent in, camera position out. Collision is a circle against
// the rectangles of buildings, fences and walls (core/collision.ts). Speeds are in config/player.ts.

export type Movement = {
  enter: (x: number, z: number, yaw: number) => void;
  update: (dt: number, intent: MoveIntent) => void;
  teleport: (x: number, z: number) => void;
  nudge: (dx: number, dz: number) => void; // moves by a delta in 0.25 m steps with collision (tests)
  position: () => [number, number];
};

export function createMovement(camera: THREE.PerspectiveCamera, controls: PointerLockControls, rects: Rect[]): Movement {
  const clampSolid = () => {
    const p = { x: camera.position.x, z: camera.position.z };
    if (resolveCircle(p, PLAYER.radius, rects)) {
      camera.position.x = p.x;
      camera.position.z = p.z;
    }
  };

  return {
    enter(x, z, yaw) {
      camera.rotation.set(0, yaw, 0, "YXZ");
      camera.position.set(x, PLAYER.eyeHeight, z);
    },
    update(dt, intent) {
      const step = Math.min(dt, 0.05) * (intent.run ? PLAYER.runSpeed : PLAYER.walkSpeed);
      const { forward: f, strafe: s } = intent;
      if (f || s) {
        const len = Math.hypot(f, s);
        if (f) controls.moveForward((f / len) * step);
        if (s) controls.moveRight((s / len) * step);
      }
      camera.position.y = PLAYER.eyeHeight;
      clampSolid();
    },
    teleport(x, z) {
      camera.position.set(x, PLAYER.eyeHeight, z);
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
    position: () => [camera.position.x, camera.position.z],
  };
}
