import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

// The player's hands (hand.glb): one rigged right hand, mirrored for the left. The GLB has one clip
// per finger pose. A weapon's sockets say where each hand goes and which pose it takes.

export type HandSide = "R" | "L";

export type Hand = {
  root: THREE.Object3D;
  aimForearm: (elbow: THREE.Vector3) => void; // world space; needs up-to-date world matrices
};

const UP = new THREE.Vector3(0, 1, 0); // a bone's length runs along its own Y

function createHand(gltf: GLTF, side: HandSide, pose: string): Hand {
  const clip = gltf.animations.find((c) => c.name === pose);
  if (!clip) throw new Error(`hand.glb has no pose "${pose}"`);
  const root = clone(gltf.scene);
  if (side === "L") root.scale.x = -1;
  for (const track of clip.tracks) {
    const [bone, property] = track.name.split(".");
    if (property === "quaternion" && bone !== "forearm") root.getObjectByName(bone)?.quaternion.fromArray(track.values);
  }
  const forearm = root.getObjectByName("forearm");
  if (!forearm?.parent) throw new Error("hand.glb has no forearm bone");
  const parent = forearm.parent;
  const dir = new THREE.Vector3();
  const rest = forearm.quaternion.clone();
  const restDir = UP.clone().applyQuaternion(rest);
  return {
    root,
    aimForearm(elbow) {
      parent.worldToLocal(dir.copy(elbow)).sub(forearm.position).normalize();
      // from the rest pose, the shortest way: any other turn would twist the skin of the wrist and make it thin
      forearm.quaternion.setFromUnitVectors(restDir, dir).multiply(rest);
    },
  };
}

// Puts a hand on every socket the weapon has. `grips` says which hand goes to which socket: a gun held in
// the left hand has [["L", "socket_R"]], because socket_R is the main handle.
export type Grips = readonly (readonly [HandSide, string])[];
const BOTH: Grips = [["R", "socket_R"], ["L", "socket_L"]];

export function attachHands(weapon: THREE.Object3D, hand: GLTF, grips = BOTH): Map<HandSide, Hand> {
  const hands = new Map<HandSide, Hand>();
  for (const [side, name] of grips) {
    const socket = weapon.getObjectByName(name);
    if (!socket) continue;
    const h = createHand(hand, side, String(socket.userData.pose));
    socket.add(h.root);
    hands.set(side, h);
  }
  if (hands.size === 0) throw new Error("the weapon has no hand socket");
  return hands;
}
