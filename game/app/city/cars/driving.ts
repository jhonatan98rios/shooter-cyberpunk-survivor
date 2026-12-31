import * as THREE from "three";
import { CARS, CHASE_CAMERA as C } from "../config/cars";
import { PLAYER } from "../config/player";
import { clearShare, resolveCircle, type Rect } from "../core/collision";
import { groundAt } from "../core/ground";
import { angleDiff } from "../core/math";
import type { MoveIntent } from "../player/input";
import type { Movement } from "../player/movement";
import type { Player } from "../player/player";
import type { Car } from "./car";
import type { Fleet } from "./fleet";
import type { Drivers } from "./motion";

// The player and a car: getting in, driving it with the camera high behind it, and getting out.
// While he drives, the car takes the hits meant for him; when it blows up he dies in it (game.ts).

export type Driving = {
  car: () => Car | null;
  enter: () => boolean; // into the nearest car in reach
  leave: () => void; // out, next to the car. It rolls to a stop by itself
  drop: () => void; // forgets the car without moving the player (a new run)
  update: (dt: number, intent: MoveIntent, others?: Drivers) => void; // moves every car. others: who else is driving
};

type Opts = {
  camera: THREE.PerspectiveCamera;
  fleet: Fleet;
  player: Player;
  movement: Movement;
  rects: Rect[];
  onChange: (car: Car | null) => void;
};

export function createDriving({ camera, fleet, player, movement, rects, onChange }: Opts): Driving {
  let car: Car | null = null;
  let camYaw = 0; // the way the camera looks, as a car yaw
  let side = 0; // rad the player looks away from that, with the mouse
  let shownYaw = 0; // camera.rotation.y as it was left last frame: what differs is mouse movement
  const position = new THREE.Vector3(); // the driver's head

  const place = (dt: number) => {
    if (!car) return;
    const ground = fleet.ground(car);
    position.set(car.x, ground + 1.2, car.z);
    side += angleDiff(shownYaw, camera.rotation.y);
    const fast = Math.min(1, Math.abs(car.speed) / car.type.maxSpeed);
    side *= Math.exp(-C.lookReturn * Math.min(1, fast * 4) * dt);
    side = angleDiff(0, side);
    camYaw += angleDiff(camYaw, car.yaw) * (1 - Math.exp(-C.turnRate * dt));
    const yaw = camYaw + side;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    // a building behind the car: nearer, at the same height
    const back = C.distance + C.speedBack * fast;
    const clear = clearShare(car, { x: car.x - dx * (back + C.wallGap), z: car.z - dz * (back + C.wallGap) }, rects);
    const d = Math.max(0.5, clear * (back + C.wallGap) - C.wallGap);
    const [x, z] = [car.x - dx * d, car.z - dz * d];
    camera.position.set(x, Math.max(ground + C.height, groundAt(x, z) + C.overHill), z);
    shownYaw = angleDiff(0, yaw + Math.PI); // a camera looks along -Z
    camera.rotation.set(-Math.atan2(camera.position.y - ground - 1, d + C.lookAhead), shownYaw, 0, "YXZ");
  };

  const drop = () => {
    if (!car) return;
    car = null;
    player.ride = null;
    onChange(null);
  };

  const leave = () => {
    if (!car) return;
    const from = car;
    const { x: hx, z: hz } = from.type.half;
    const gap = PLAYER.radius + CARS.exitGap;
    // the driver's door, the other one, behind, in front: the first with room
    const doors = [{ x: hx + gap, z: 0.2 }, { x: -hx - gap, z: 0.2 }, { x: 0, z: -hz - gap }, { x: 0, z: hz + gap }].map((l) => from.toWorld(l));
    const free = doors.find((p) => clearShare(from, p, rects) === 1 && !resolveCircle({ ...p }, PLAYER.radius, rects) && !fleet.pushOut({ ...p }, PLAYER.radius));
    const at = free ?? doors[0];
    drop();
    movement.enter(at.x, at.z, from.yaw + Math.PI);
    movement.nudge(0, 0); // out of whatever is there
  };

  return {
    car: () => car,
    enter() {
      const next = car || !player.alive ? null : fleet.nearest(camera.position);
      if (!next) return false;
      car = next;
      player.ride = {
        position,
        takeDamage: (amount) => {
          next.takeDamage(amount);
        },
      };
      camYaw = next.yaw;
      side = 0;
      shownYaw = camera.rotation.y;
      place(0);
      onChange(next);
      return true;
    },
    leave,
    drop,
    update(dt, intent, others = new Map()) {
      if (!car) return;
      fleet.update(dt, new Map([...others, [car, { throttle: intent.forward, steer: intent.strafe, handbrake: !!intent.brake }]]));
      place(Math.min(dt, 0.05));
    },
  };
}
