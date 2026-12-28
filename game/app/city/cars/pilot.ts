import { PATROL as P } from "../config/patrols";
import type { CarType } from "../config/cars";
import type { Rect } from "../core/collision";
import { angleDiff } from "../core/math";
import type { Point } from "../enemies/nav";
import { isInView } from "../enemies/spawn";
import { BEND_X, nearestRoad, ROADS } from "../maps/downtown/plan";
import type { Car, Pedals, Pose } from "./car";

// The police at the wheel: down the right-hand lane of one road towards the target, then the handbrake and a sharp
// turn to the left, so that the car stops across the road with its right side towards him. It never takes a corner.
// Pure: game/patrols.ts calls it.

// The lane it comes down. axis: the way the road runs; dir: which way along it; centre: where its lane is on the
// other axis; end: how far along it may go.
export type Lane = { axis: "x" | "z"; dir: 1 | -1; centre: number; end: number };

const along = (l: Lane, p: Point) => (l.axis === "x" ? p.x : p.z);
const across = (l: Lane, p: Point) => (l.axis === "x" ? p.z : p.x);
const laneYaw = (l: Lane) => (l.axis === "x" ? (l.dir * Math.PI) / 2 : l.dir > 0 ? 0 : Math.PI);

export class Pilot {
  phase: "drive" | "swerve" | "stopped" = "drive";
  readonly lane: Lane;
  private goalYaw = 0; // of the swerve
  private t = 0; // s stuck, then s swerving

  constructor(lane: Lane) {
    this.lane = lane;
  }

  // He gives up the drive: the handbrake, and out once it stands.
  stop() {
    this.phase = "stopped";
  }

  // What he does with the car now. others: every car around, his own may be among them.
  update(car: Car, target: Point, others: readonly Car[], dt: number): Pedals {
    if (this.phase === "drive") this.look(car, target, others, dt);
    if (this.phase === "drive") {
      const ahead = along(this.lane, car) + this.lane.dir * P.lookAhead;
      const goal = this.lane.axis === "x" ? { x: ahead, z: this.lane.centre } : { x: this.lane.centre, z: ahead };
      const off = angleDiff(car.yaw, Math.atan2(goal.x - car.x, goal.z - car.z)); // positive: to its left
      return { throttle: car.speed < P.cruise ? 1 : 0, steer: Math.max(-1, Math.min(1, -2.5 * off)), handbrake: false };
    }
    if (this.phase === "stopped") return { throttle: 0, steer: 0, handbrake: true };

    // The wheels alone would not bring it round before it stops: the slide turns it the rest.
    const left = angleDiff(car.yaw, this.goalYaw);
    car.yawRate = Math.max(-P.spin.rate, Math.min(P.spin.rate, left * P.spin.gain));
    this.t += dt;
    if ((Math.hypot(car.vx, car.vz) < P.stopSpeed && Math.abs(left) < 0.1) || this.t > P.swerveMax) {
      this.phase = "stopped";
      car.yawRate = 0;
    }
    return { throttle: 0, steer: Math.abs(left) > 0.15 ? -Math.sign(left) : 0, handbrake: true };
  }

  // Is it time to pull the handbrake?
  private look(car: Car, target: Point, others: readonly Car[], dt: number) {
    const { lane } = this;
    const toTarget = lane.dir * (along(lane, target) - along(lane, car));
    const toEnd = lane.dir * (lane.end - along(lane, car));
    const blocked = others.some((o) => {
      const d = lane.dir * (along(lane, o) - along(lane, car));
      return o !== car && d > 0 && d < P.blockedAt && Math.abs(across(lane, o) - across(lane, car)) < car.type.half.x + o.type.half.x + 0.3;
    });
    this.t = Math.abs(car.speed) < P.stuck.speed ? this.t + dt : 0;
    if (toTarget > P.swerveAt && toEnd > P.swerveAt && !blocked && this.t < P.stuck.time) return;
    this.phase = "swerve";
    this.t = 0;
    // to the left; only when he already got behind it, to the right, so that the right side faces him all the same
    this.goalYaw = laneYaw(lane) + (toTarget > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
}

// Where a car of this type can come from now: on the target's road, facing him, out of his sight or far away, with
// its lane free. Null when there is no such place.
export function arrival(type: CarType, target: Point, facing: Point, hideAngle: number, rects: readonly Rect[], cars: readonly Car[]): { pose: Pose; lane: Lane } | null {
  const near = nearestRoad(target.x, target.z);
  const road = ROADS.find((r) => r.axis === near.axis && r.centre === near.centre && r.min === near.min)!;
  const limit = road.axis === "x" ? BEND_X : Infinity; // it keeps to the straight part of an avenue
  const lo = Math.max(road.min, -limit) + P.endMargin;
  const hi = Math.min(road.max, limit) - P.endMargin;
  const pos = road.axis === "x" ? target.x : target.z;
  const ahead = Math.sign(road.axis === "x" ? facing.x : facing.z) || 1;
  const spots = [...P.from.ahead.map((d) => ({ d, side: ahead, far: true })), ...P.from.behind.map((d) => ({ d, side: -ahead, far: false }))];
  for (const { d, side, far } of spots) {
    const at = pos + side * d;
    if (at < lo || at > hi) continue;
    const dir = side > 0 ? -1 : 1;
    // traffic keeps to the right: of +X that is +Z, of +Z it is -X
    const right = road.axis === "x" ? dir : -dir;
    const lane: Lane = { axis: road.axis, dir, centre: road.centre + right * (road.half - P.laneInset), end: dir > 0 ? hi : lo };
    const p = road.axis === "x" ? { x: at, z: lane.centre } : { x: lane.centre, z: at };
    if (!far && isInView(p, target, facing, hideAngle, rects)) continue;
    const taken = cars.some((c) => {
      const k = dir * (along(lane, c) - at);
      return k > -12 && k < d - P.swerveAt && Math.abs(across(lane, c) - lane.centre) < type.half.x + c.type.half.x + 0.3;
    });
    if (!taken) return { pose: { ...p, yaw: laneYaw(lane) }, lane };
  }
  return null;
}
