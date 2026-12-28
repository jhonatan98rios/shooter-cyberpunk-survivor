import type * as THREE from "three";
import { EVASION_MAX } from "../config/enemies";
import { PLAYER } from "../config/player";
import { LEVELING } from "../config/progression";
import type { Target } from "../core/target";
import { NO_IMPLANTS, statsAt, type PlayerStats } from "./stats";

// The player's body: health, damage and death. The camera is its eye. Input, movement and the
// weapon are separate (input.ts, movement.ts, weapon.ts). Numbers are in config/player.ts.

export type PlayerEvents = {
  onDamage: (hp: number, amount: number) => void;
  onHeal: (hp: number) => void;
  onDeath: () => void;
};

// What he sits in: enemies aim at it, and it takes the damage.
export type Ride = { position: THREE.Vector3; takeDamage: (amount: number) => void };

export class Player implements Target {
  stats: PlayerStats = statsAt(1);
  healthCards = 0; // health upgrades taken in this run
  implants = NO_IMPLANTS;
  hp = this.stats.maxHp;
  alive = true;
  evasion = 0;
  invulnerable = false; // in a dash
  private surfing = false;
  ride: Ride | null = null;
  private level = 1;
  private sinceHit = Infinity; // s
  private camera: THREE.PerspectiveCamera;
  private events: PlayerEvents;

  constructor(camera: THREE.PerspectiveCamera, events: PlayerEvents) {
    this.camera = camera;
    this.events = events;
  }

  get position() {
    return this.ride?.position ?? this.camera.position;
  }

  get hitShare() {
    return this.surfing ? PLAYER.surf.hitShare : 1 - EVASION_MAX * this.evasion;
  }

  takeDamage(amount: number) {
    if (!this.alive) return;
    if (this.ride) return this.ride.takeDamage(amount);
    this.hurt(amount);
  }

  // Damage that reaches him inside a car too: a crash.
  hurt(amount: number) {
    if (this.alive) this.lose(amount * (1 - this.stats.armor));
  }

  // Dead at once, whatever he wears or sits in.
  kill() {
    if (this.alive) this.lose(this.hp);
  }

  // Under a falling block: a share of his full health, whatever he wears.
  crush(share: number) {
    if (this.alive) this.lose(this.stats.maxHp * share);
  }

  private lose(taken: number) {
    if (this.invulnerable) return;
    this.sinceHit = 0;
    this.hp = Math.max(0, this.hp - taken);
    this.events.onDamage(this.hp, taken);
    if (this.hp <= 0) {
      this.alive = false;
      this.events.onDeath();
    }
  }

  // Health comes back on its own when nobody has hit him for a while.
  // speed (m/s) makes him harder to hit, surfing on a moving car much more.
  update(dt: number, speed = 0, surfing = false) {
    this.surfing = surfing;
    this.evasion = Math.min(1, speed / PLAYER.runSpeed);
    this.sinceHit += dt;
    if (this.sinceHit >= PLAYER.regen.delay) this.heal(this.stats.maxHp * PLAYER.regen.rate * dt);
  }

  heal(amount: number) {
    if (!this.alive || amount <= 0 || this.hp >= this.stats.maxHp) return;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
    this.events.onHeal(this.hp);
  }

  // New attributes for a new level, and part of his health back.
  levelUp(level: number) {
    this.level = level;
    this.stats = statsAt(level, this.healthCards, this.implants);
    this.heal(this.stats.maxHp * LEVELING.heal);
  }

  // The health card: a higher maximum, and the difference as health.
  addHealthCard() {
    const before = this.stats.maxHp;
    this.stats = statsAt(this.level, ++this.healthCards, this.implants);
    this.heal(this.stats.maxHp - before);
  }

  // A new run, with these implants.
  reset(implants = NO_IMPLANTS) {
    this.level = 1;
    this.healthCards = 0;
    this.implants = implants;
    this.stats = statsAt(1, 0, implants);
    this.hp = this.stats.maxHp;
    this.alive = true;
    this.surfing = false;
    this.invulnerable = false;
    this.sinceHit = Infinity;
    this.ride = null;
  }

  chest(out: THREE.Vector3) {
    if (this.ride) return out.copy(this.ride.position);
    return out.set(this.camera.position.x, this.camera.position.y - PLAYER.chestDrop, this.camera.position.z);
  }

  facing(out: THREE.Vector3) {
    return this.camera.getWorldDirection(out);
  }
}
