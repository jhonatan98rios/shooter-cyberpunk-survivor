import type * as THREE from "three";
import { PLAYER } from "../config/player";
import type { Target } from "../core/target";

// The player's body: health, damage and death. The camera is its eye. Input, movement and the
// weapon are separate (input.ts, movement.ts, weapon.ts). Numbers are in config/player.ts.

export type PlayerEvents = {
  onDamage: (hp: number, amount: number) => void;
  onDeath: () => void;
};

export class Player implements Target {
  hp: number = PLAYER.hp;
  alive = true;
  private camera: THREE.PerspectiveCamera;
  private events: PlayerEvents;

  constructor(camera: THREE.PerspectiveCamera, events: PlayerEvents) {
    this.camera = camera;
    this.events = events;
  }

  get position() {
    return this.camera.position;
  }

  takeDamage(amount: number) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.events.onDamage(this.hp, amount);
    if (this.hp <= 0) {
      this.alive = false;
      this.events.onDeath();
    }
  }

  reset() {
    this.hp = PLAYER.hp;
    this.alive = true;
  }

  chest(out: THREE.Vector3) {
    return out.set(this.camera.position.x, this.camera.position.y - PLAYER.chestDrop, this.camera.position.z);
  }

  facing(out: THREE.Vector3) {
    return this.camera.getWorldDirection(out);
  }
}
