import * as THREE from "three";
import { URUBU } from "../config/machines";
import { resolveCircle, type Rect } from "../core/collision";
import { groundAt, groundNormal } from "../core/ground";

// A rider who is off his motorcycle, thrown by a car or shot: he flies, turns over, lands, slides and lies on his side. He has no skeleton
// (art/desert/ride.py), so he stays as he sat. Pure: riders.ts draws him. x, y, z: the middle of his body.

const T = URUBU.thrown;
const STEP = 0.3; // m between two wall checks
const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();
const turn = new THREE.Quaternion();

type P = { x: number; y: number; z: number };

export class Thrown {
  x: number;
  y: number;
  z: number;
  readonly rotation = new THREE.Quaternion();
  landings = 0;
  private vx: number;
  private vy: number;
  private vz: number;
  private t = 0; // s since he was thrown
  private lieT = 0; // s on the ground
  private lie = new THREE.Quaternion(); // how he ends up
  private readonly axis = new THREE.Vector3();
  private readonly rate: number; // rad/s

  // own: m/s, how fast he rode. shove: m/s, of the car. up: m/s
  constructor(at: P, from: THREE.Quaternion, own: { x: number; z: number }, shove: { x: number; z: number }, up: number = T.up, rng: () => number = Math.random) {
    this.x = at.x;
    this.y = at.y;
    this.z = at.z;
    this.rotation.copy(from);
    this.vx = own.x * T.own + shove.x * T.shove;
    this.vz = own.z * T.own + shove.z * T.shove;
    const speed = Math.hypot(this.vx, this.vz);
    this.vy = up + speed * T.upPerSpeed;
    this.axis.set(this.vz, (rng() - 0.5) * speed, -this.vx); // head over heels the way he flies, never quite straight
    if (speed < 1e-3) this.axis.set(1, 0, 0);
    this.axis.normalize();
    this.rate = T.spin + speed * T.spinPerSpeed;
  }

  // He lies still: a car goes over him from now on.
  get rests() {
    return this.lieT > 0.5 && Math.hypot(this.vx, this.vz) < 0.3;
  }

  get gone() {
    return this.t >= T.time;
  }

  update(dt: number, rects: Rect[]) {
    this.t += dt;
    if (this.rests) return;
    const n = Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * dt) / STEP));
    for (let i = 0; i < n; i++) {
      this.x += (this.vx * dt) / n;
      this.z += (this.vz * dt) / n;
      resolveCircle(this, T.radius, rects);
    }
    this.y += this.vy * dt - (URUBU.gravity * dt * dt) / 2; // as high at any frame rate
    this.vy -= URUBU.gravity * dt;
    const floor = groundAt(this.x, this.z) + T.lying;
    if (this.landings === 0) this.rotation.premultiply(turn.setFromAxisAngle(this.axis, this.rate * dt));
    if (this.y <= floor) {
      this.y = floor;
      if (this.vy < -T.bounce.from) {
        this.landings++;
        this.vy *= -T.bounce.up;
        this.vx *= T.bounce.along;
        this.vz *= T.bounce.along;
      } else this.vy = 0;
      this.landings ||= 1;
    }
    if (this.landings === 0) return;
    if (this.lieT === 0) this.chooseSide();
    this.lieT += dt;
    this.rotation.slerp(this.lie, 1 - Math.exp(-T.flop * dt));
    const slower = Math.exp(-T.drag * dt);
    this.vx *= slower;
    this.vz *= slower;
  }

  // The side that is nearer to the ground, along the slope.
  private chooseSide() {
    const side = axis.set(1, 0, 0).applyQuaternion(this.rotation).y >= 0 ? 1 : -1;
    axis.set(0, 0, 1).applyQuaternion(this.rotation);
    const yaw = Math.atan2(axis.x, axis.z);
    const n = groundNormal(this.x, this.z);
    this.lie.setFromUnitVectors(UP, axis.set(n.x, n.y, n.z));
    this.lie.multiply(turn.setFromAxisAngle(UP, yaw));
    this.lie.multiply(turn.setFromAxisAngle(axis.set(0, 0, 1), (side * Math.PI) / 2));
  }
}
