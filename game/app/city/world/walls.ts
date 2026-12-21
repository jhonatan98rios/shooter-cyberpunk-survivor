import * as THREE from "three";
import { RENDER } from "../config/render";
import { WALLS, WALL_H } from "../plan";

// The invisible walls of plan.ts, drawn only when the "Walls" button is on (debug aid).

export function createWallOverlay(scene: THREE.Scene): { setVisible: (on: boolean) => void; dispose: () => void } {
  const mat = new THREE.MeshBasicMaterial({ color: RENDER.wallDebug.color, transparent: true, opacity: RENDER.wallDebug.opacity, depthWrite: false });
  const group = new THREE.Group();
  group.visible = false;
  for (const w of WALLS) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.sx, WALL_H, w.sz), mat);
    m.position.set(w.x, WALL_H / 2, w.z);
    group.add(m);
  }
  scene.add(group);
  return {
    setVisible(on) {
      group.visible = on;
    },
    dispose() {
      group.removeFromParent();
      group.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
      mat.dispose();
    },
  };
}
