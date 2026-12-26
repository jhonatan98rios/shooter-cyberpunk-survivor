import type * as THREE from "three";

// What an enemy shoots at and walks toward. The player implements it. Enemies never touch the camera,
// so a decoy, a car or a second player could be a Target too.
export type Target = {
  readonly alive: boolean;
  readonly position: THREE.Vector3; // eye position, live (do not store a copy)
  readonly evasion: number; // 0..1: how hard it is to hit because of its speed (0 standing)
  readonly hitShare: number; // 0..1: of the shots that would hit it standing still, how many do now
  chest: (out: THREE.Vector3) => THREE.Vector3; // where bullets are aimed
  facing: (out: THREE.Vector3) => THREE.Vector3; // unit vector the target looks along
  takeDamage: (amount: number) => void;
};
