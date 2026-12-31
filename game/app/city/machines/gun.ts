import { randIn } from "../core/math";

// The rhythm of a machine's gun: it rests, warns for a moment (the eye gets bright, the barrels spin up), fires a burst and
// rests again. Pure: who holds it says when it may, and draws the shots.

export type GunRhythm = { aim: number; shots: number; interval: number; rest: readonly [number, number] }; // s, how many, s, s

export class Gun {
  private phase: "rest" | "aim" | "fire" = "rest";
  private t: number; // s until the next thing happens
  private left = 0; // shots

  constructor(private type: GunRhythm, private rng: () => number = Math.random) {
    this.t = randIn(type.rest, rng) / 2;
  }

  // It aims or fires: it holds a turn to shoot.
  get busy() {
    return this.phase !== "rest";
  }

  get firing() {
    return this.phase === "fire";
  }

  // 0..1: how far it has warned.
  get warmth() {
    return this.phase === "rest" ? 0 : this.phase === "fire" ? 1 : 1 - this.t / this.type.aim;
  }

  stop() {
    this.phase = "rest";
    this.t = randIn(this.type.rest, this.rng);
  }

  // can: it points at him and nothing is between them. mayStart: it is its turn.
  update(dt: number, can: boolean, mayStart: boolean, shoot: () => void) {
    this.t -= dt;
    if (this.phase === "rest") {
      if (this.t > 0 || !can || !mayStart) return;
      this.phase = "aim";
      this.t = this.type.aim;
      return;
    }
    if (!can) return this.stop(); // he got away behind something
    if (this.phase === "aim") {
      if (this.t > 0) return;
      this.phase = "fire";
      this.left = this.type.shots;
      this.t = 0;
    }
    while (this.t <= 0 && this.left > 0) {
      shoot();
      this.left--;
      this.t += this.type.interval;
    }
    if (this.left <= 0) this.stop();
  }
}
