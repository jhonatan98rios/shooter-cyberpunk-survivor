import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Fleet } from "../cars/fleet";
import type { Car } from "../cars/car";
import type { Rect } from "../core/collision";
import { groundNormal } from "../core/ground";
import type { HitWorld } from "../core/hits";
import { simplifyMaterials } from "../core/simple-materials";
import type { Target } from "../core/target";
import { radialTexture } from "../core/textures";
import type { Cover } from "../cover/probe";
import type { Nav } from "../enemies/nav";
import type { Dust } from "../fx/dust";
import type { Explosion } from "../fx/explosions";

// What the machines of the desert have in common.

export type MachineOpts = {
  world: THREE.Scene;
  hits: HitWorld;
  rects: Rect[]; // ruins and fences
  nav: Nav;
  bigNav: Nav; // the ways the boss fits through
  cover: Cover;
  onCover: (at: THREE.Vector3, normal: THREE.Vector3) => void;
  target: Target;
  feet: () => number; // m, how high his are
  fleet: () => Fleet;
  driven: () => Car | null; // the car he sits in
  explode: (at: THREE.Vector3, kind: Explosion) => void;
  ram: (damage: number, push: { x: number; z: number }) => void; // one of them drove into him
  onKill: (xp: number) => void;
  dust: Dust | null; // null where there is no sand
  shine: THREE.Color; // of the highlight
  simpleMaterials: boolean;
  liveShadows: boolean;
};

type Box = { size: readonly [number, number, number]; at: readonly [number, number, number] };
export const boxesOf = (list: readonly Box[]) => mergeGeometries(list.map(({ size, at }) => new THREE.BoxGeometry(...size).translate(...at)));

// A model of ours, with its lights apart: `R_eye` gets a material per machine, so that one can warn alone.
export async function loadMachine(loader: GLTFLoader, file: string, { simpleMaterials, liveShadows }: Pick<MachineOpts, "simpleMaterials" | "liveShadows">): Promise<THREE.Group> {
  const { scene } = await loader.loadAsync(file);
  if (simpleMaterials) simplifyMaterials(scene);
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = liveShadows;
  });
  return scene;
}

export function ownEye(root: THREE.Object3D, color: THREE.Color): THREE.MeshBasicMaterial {
  const eye = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === "R_eye") o.material = eye;
  });
  return eye;
}

// A dark spot under it, where there is no real shadow.
export function darkSpot(width: number, length: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: radialTexture(true), transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2), mat);
  mesh.position.y = 0.06;
  mesh.raycast = () => {};
  return mesh;
}

// Lays something with this yaw on the slope there. share: 0..1, how much of the way it turns now.
const up = new THREE.Vector3(0, 1, 0);
const normal = new THREE.Vector3();
const slope = new THREE.Quaternion();
const heading = new THREE.Quaternion();
export function layOnGround(root: THREE.Object3D, x: number, z: number, yaw: number, across: number, share: number) {
  const n = groundNormal(x, z, across);
  slope.setFromUnitVectors(up, normal.set(n.x, n.y, n.z)).multiply(heading.setFromAxisAngle(up, yaw));
  root.quaternion.slerp(slope, share);
}
