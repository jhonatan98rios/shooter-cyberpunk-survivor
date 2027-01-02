import { URUBU as U } from "../config/machines";
import type { Point } from "../enemies/nav";
import type { RiderBrain } from "./rider-brain";

// Who of the Urubus may attack. In a car or on a motorcycle the player is chased by all of them at once; on foot they circle
// around him and come one at a time. Pure.

export class RiderTurns {
  private one: RiderBrain | null = null; // whose turn it is
  private charged = false; // he has begun his charge
  private t = 0; // s since his turn began, or since the last one did
  private turns = 0;
  private last = new WeakMap<RiderBrain, number>(); // the number of his last turn

  // all: those alive. open: the player can be attacked. chase: he drives.
  update(dt: number, all: readonly RiderBrain[], prey: Point, sees: (b: RiderBrain) => boolean, open: boolean, chase: boolean) {
    this.t += dt;
    if (chase && open) {
      this.one = null;
      this.t = 0; // he gets out: a moment to breathe, unless one is charging already
      for (const b of all) b.order = "free";
      return;
    }
    const far = (b: RiderBrain) => Math.hypot(b.x - prey.x, b.z - prey.z);
    const nearest = (list: RiderBrain[]) => list.reduce<RiderBrain | null>((a, b) => (a && far(a) <= far(b) ? a : b), null);
    if (this.one && (!open || this.over(this.one, all))) this.one = null;
    if (!this.one && open) {
      // he got out while they charged: the nearest may go on
      const going = nearest(all.filter((b) => b.order === "free" && b.mode === "charge"));
      if (going) this.begin(going);
      else if (this.t >= U.turns.every) {
        const ready = all.filter((b) => !b.down && b.mode !== "past" && far(b) < U.charge.from);
        ready.sort((a, b) => (this.last.get(a) ?? 0) - (this.last.get(b) ?? 0) || far(a) - far(b));
        const next = ready.find(sees) ?? (this.t >= U.turns.every + U.turns.blind ? ready[0] : null); // he hides: one goes and looks for him
        if (next) this.begin(next);
      }
    }
    for (const b of all) b.order = b === this.one ? "attack" : "circle";
  }

  private begin(b: RiderBrain) {
    this.one = b;
    this.charged = false;
    this.t = 0;
    this.last.set(b, ++this.turns);
  }

  private over(b: RiderBrain, all: readonly RiderBrain[]) {
    this.charged ||= b.mode === "charge";
    return !all.includes(b) || b.down || b.mode === "past" || (this.charged && b.mode !== "charge") || this.t > U.turns.most;
  }

  clear() {
    this.one = null;
    this.t = 0;
  }
}
