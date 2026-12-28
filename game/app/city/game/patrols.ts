import type { Car, Pedals } from "../cars/car";
import type { Fleet } from "../cars/fleet";
import type { Drivers } from "../cars/motion";
import { arrival, Pilot } from "../cars/pilot";
import { PATROL as P, type PatrolCar } from "../config/patrols";
import { ENEMIES } from "../config/enemies";
import type { Rect } from "../core/collision";
import type { Boost, Post } from "../enemies/enemy";
import type { Nav, Point } from "../enemies/nav";
import { isInView } from "../enemies/spawn";
import type { Exit } from "../enemies/squad";

// The police cars of a run: brings one with its crew on board, drives it (cars/pilot.ts), lets the crew out behind it
// and takes the car away once it is out of the way. When one comes is up to the director. Numbers: config/patrols.ts.

export type Patrols = {
  // A car with these tiers on board. False when there is no good place for it, or enough of them are around.
  send: (stars: number, crew: readonly number[], boost: Boost) => boolean;
  // Returns who drives what; call it before the fleet moves. driven: the player's car. hacked: its driver has no say in
  // it; the crew waits inside, and gets out when it is over and the car stands.
  update: (dt: number, driven: Car | null, hacked?: (car: Car) => boolean) => Drivers;
  aboard: () => number[]; // people still in the cars, of each tier
  drives: (car: Car) => boolean; // the police are at the wheel of this one
  exploded: (car: Car) => void; // the ones still inside die with it
  clear: () => void; // forgets them all (the fleet takes its cars back itself)
};

type Opts = {
  fleet: Pick<Fleet, "cars" | "spawn" | "remove">;
  rects: Rect[];
  nav: Nav; // the roads of the map
  target: () => Point;
  facing: () => Point;
  getOut: (tier: number, boost: Boost, from: Exit) => void;
  onLost: (tier: number) => void; // one died inside the car
};

type Patrol = { car: Car; kind: PatrolCar; pilot: Pilot; crew: number[]; out: number; boost: Boost; doorT: number };

// A place behind the car, on its left, `along` metres to its front. It is good while the car is whole and the target
// is on the other side.
export function postBehind(car: Car, along: number, radius: number): Post {
  return (target) => {
    if (car.broken) return null;
    const t = car.toLocal(target);
    const { x: hx, z: hz } = car.type.half;
    // from the corner next to him, how far around to the left he is
    const past = Math.abs(t.z) - hz;
    if (t.x > -hx && (past <= 0 || Math.atan2(t.x + hx, past) > P.flankAngle)) return null;
    return car.toWorld({ x: hx + P.postGap + radius, z: along });
  };
}

export function createPatrols({ fleet, rects, nav, target, facing, getOut, onLost }: Opts): Patrols {
  let patrols: Patrol[] = [];
  const { hideAngle } = ENEMIES[0].spawn;

  const far = (car: Car) => {
    const t = target();
    return Math.hypot(car.x - t.x, car.z - t.z) > P.goneDistance;
  };

  // Out of the car, one after the other, next to the doors on its left.
  const unload = (p: Patrol, dt: number) => {
    p.doorT -= dt;
    if (p.doorT > 0 || !p.crew.length) return;
    p.doorT = P.doorTime;
    const tier = p.crew.shift()!;
    const { radius } = ENEMIES[tier];
    const at = p.car.toWorld({ x: p.car.type.half.x + radius + 0.05, z: p.kind.posts[p.out] > 0 ? P.doorAlong : -P.doorAlong });
    getOut(tier, p.boost, { at, post: postBehind(p.car, p.kind.posts[p.out], radius) });
    p.out++;
    if (!p.crew.length) p.car.occupied = false;
  };

  return {
    send(stars, crew, boost) {
      const kind = P.cars.findLast((c) => c.fromStar <= stars);
      if (!kind || patrols.filter((p) => !p.car.broken && !far(p.car)).length >= P.maxNear) return false;
      const from = arrival(nav, kind.type, target(), facing(), hideAngle, rects, fleet.cars);
      const car = from && fleet.spawn(kind.type, from.pose);
      if (!car) return false;
      car.vx = Math.sin(car.yaw) * P.cruise;
      car.vz = Math.cos(car.yaw) * P.cruise;
      car.occupied = true;
      patrols.push({ car, kind, pilot: new Pilot(from.lane), crew: [...crew], out: 0, boost, doorT: 0 });
      return true;
    },
    update(dt, driven, hacked = () => false) {
      const drivers = new Map<Car, Pedals>();
      patrols = patrols.filter((p) => {
        const { car, pilot } = p;
        if (p.crew.length && !car.broken) {
          if (hacked(car)) {
            pilot.stop();
            return true;
          }
          drivers.set(car, pilot.update(car, target(), fleet.cars, dt));
          if (pilot.phase === "stopped" && Math.hypot(car.vx, car.vz) < P.stopSpeed) unload(p, dt);
          return true;
        }
        if (car === driven || !far(car) || isInView(car, target(), facing(), hideAngle, rects)) return true;
        fleet.remove(car);
        return false;
      });
      return drivers;
    },
    aboard() {
      const n = ENEMIES.map(() => 0);
      for (const p of patrols) if (!p.car.broken) for (const tier of p.crew) n[tier]++;
      return n;
    },
    drives: (car) => car.occupied && !car.broken,
    exploded(car) {
      const p = patrols.find((q) => q.car === car);
      if (p) p.crew.splice(0).forEach(onLost);
    },
    clear() {
      patrols = [];
    },
  };
}
