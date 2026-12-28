import { describe, expect, test } from "bun:test";
import { TROOPER } from "../config/enemies";
import { mulberry32 } from "../core/math";
import { Enemy, hitChance } from "./enemy";

const make = () => new Enemy(TROOPER, 0, mulberry32(1));

describe("Enemy.takeDamage", () => {
  test("a body shot hurts without killing", () => {
    const e = make();
    expect(e.takeDamage(40, "body")).toEqual({ head: false, killed: false });
    expect(e.hp).toBe(TROOPER.health - 40);
  });
  test("a head shot multiplies the damage", () => {
    const e = make();
    e.takeDamage(20, "head");
    expect(e.hp).toBe(TROOPER.health - 20 * TROOPER.headMul);
  });
  test("reaching zero kills, and a dead enemy takes no more", () => {
    const e = make();
    expect(e.takeDamage(100, "body")).toEqual({ head: false, killed: true });
    expect(e.dead).toBe(true);
    expect(e.takeDamage(100, "head")).toBeNull();
  });
  test("a hit makes him shoot back soon, never later than before", () => {
    const e = make();
    e.shootT = 10;
    e.takeDamage(1, "body");
    expect(e.shootT).toBe(TROOPER.hitReaction);
    e.shootT = 0.1;
    e.takeDamage(1, "body");
    expect(e.shootT).toBe(0.1);
  });
});

describe("Enemy boost", () => {
  test("multiplies the health and damage of the class", () => {
    const e = new Enemy(TROOPER, 0, mulberry32(1), { health: 2, damage: 1.5 });
    expect([e.hp, e.damage]).toEqual([TROOPER.health * 2, TROOPER.damage * 1.5]);
    expect([make().hp, make().damage]).toEqual([TROOPER.health, TROOPER.damage]);
  });
});

describe("Enemy.shotDone", () => {
  test("a fired shot resets the timer inside the jitter band and raises the aim pose", () => {
    const e = make();
    e.shotDone(true);
    expect(e.shootT).toBeGreaterThanOrEqual(TROOPER.shotInterval * TROOPER.shotJitter[0]);
    expect(e.shootT).toBeLessThanOrEqual(TROOPER.shotInterval * TROOPER.shotJitter[1]);
    expect(e.aimT).toBe(TROOPER.aimPose);
  });
  test("a blocked shot retries soon and does not raise the aim pose", () => {
    const e = make();
    e.shotDone(false);
    expect(e.shootT).toBe(TROOPER.blockedRetry);
    expect(e.aimT).toBe(0);
  });
  test("the same seed gives the same first-shot delay", () => {
    expect(new Enemy(TROOPER, 0, mulberry32(9)).shootT).toBe(new Enemy(TROOPER, 0, mulberry32(9)).shootT);
  });
});

describe("Enemy.clip", () => {
  test("chasing: walk, or walk-and-fire while the shooting pose is up", () => {
    const e = make();
    e.state = "chase";
    expect(e.clip()).toBe("walk");
    e.aimT = 1;
    expect(e.clip()).toBe("fireWalk");
  });
  test("engaged: idle, or fire-idle in the shooting pose", () => {
    const e = make();
    e.state = "engage";
    expect(e.clip()).toBe("idle");
    e.aimT = 1;
    expect(e.clip()).toBe("fireIdle");
  });
  test("strafing always uses the walking-fire clip", () => {
    const e = make();
    e.state = "engage";
    e.strafeDir = 1;
    expect(e.strafing).toBe(true);
    expect(e.clip()).toBe("fireWalk");
    e.state = "chase";
    expect(e.strafing).toBe(false); // a leftover direction does not count outside engage
  });
  test("idle (target dead): always idle, whatever the shooting pose", () => {
    const e = make();
    e.state = "idle";
    e.aimT = 1;
    expect(e.clip()).toBe("idle");
  });
});

describe("Enemy.flank", () => {
  test("is different for every slot, alternates sides and stays within [spread/2, spread]", () => {
    const f = [0, 1, 2, 3, 4, 5, 6, 7].map((slot) => new Enemy(TROOPER, slot).flank);
    expect(new Set(f).size).toBe(f.length);
    f.forEach((v, i) => {
      expect(Math.sign(v)).toBe(i % 2 ? 1 : -1);
      expect(Math.abs(v)).toBeGreaterThanOrEqual(TROOPER.flank.spread / 2);
      expect(Math.abs(v)).toBeLessThanOrEqual(TROOPER.flank.spread);
    });
  });
  test("does not depend on the rng", () => {
    expect(new Enemy(TROOPER, 3, mulberry32(1)).flank).toBe(new Enemy(TROOPER, 3, mulberry32(99)).flank);
  });
});

describe("Enemy fall and body", () => {
  test("falls from 0 to 1 over deathFall and stays at 1", () => {
    const e = make();
    expect(e.fall).toBe(0);
    e.deadT = TROOPER.deathFall / 2;
    expect(e.fall).toBeCloseTo(0.25);
    e.deadT = TROOPER.deathFall * 10;
    expect(e.fall).toBe(1);
  });
  test("the body goes only after corpseTime", () => {
    const e = make();
    e.deadT = 100;
    expect(e.gone).toBe(false); // alive
    e.dead = true;
    e.deadT = TROOPER.corpseTime - 0.1;
    expect(e.gone).toBe(false);
    e.deadT = TROOPER.corpseTime + 0.1;
    expect(e.gone).toBe(true);
  });
});

describe("Enemy knocked down", () => {
  const { time, rise } = TROOPER.knockdown;
  const run = (e: Enemy, s: number) => {
    for (let t = 0; t < s; t += 0.01) e.recover(0.01);
  };
  test("falls, lies until the time is up, then gets up", () => {
    const e = make();
    e.turnT = 2;
    e.knockDown(0, 0);
    expect([e.down, e.fall, e.turnT]).toEqual([true, 0, 0]);
    run(e, TROOPER.knockdown.fall + 0.02);
    expect(e.fall).toBe(1);
    run(e, time - TROOPER.knockdown.fall - 0.1);
    expect(e.fall).toBe(1);
    run(e, rise / 2);
    expect(e.fall).toBeGreaterThan(0);
    expect(e.fall).toBeLessThan(1);
    run(e, rise);
    expect([e.down, e.fall]).toEqual([false, 0]);
  });
  test("a second hit does not start it over", () => {
    const e = make();
    e.knockDown(0, 0);
    run(e, time - 0.5);
    e.knockDown(0, 0);
    run(e, rise + 0.6);
    expect(e.down).toBe(false);
  });
  test("asks for room only once he is getting up", () => {
    const e = make();
    e.knockDown(0, 0);
    expect(e.recover(time - 0.1)).toBe(false);
    expect(e.recover(0.2)).toBe(true);
  });
  test("killed on the ground, he stays lying and is not down any more", () => {
    const e = make();
    e.knockDown(0, 0);
    run(e, 1);
    e.takeDamage(999, "body");
    expect([e.dead, e.down, e.fall]).toEqual([true, false, 1]);
  });
  test("falls on his back away from what hit him, and is shoved that way", () => {
    const e = make();
    e.knockDown(10, 0);
    expect(e.yaw).toBeCloseTo(-Math.PI / 2); // faces it
    e.push.step(e, e.type.radius, [], 0.1);
    expect(e.x).toBeGreaterThan(0.5);
  });
  test("one killed by the hit falls just as fast; the next bullet victim falls slowly again", () => {
    const e = make();
    e.takeDamage(999, "body");
    e.knockDown(10, 0);
    e.deadT = TROOPER.knockdown.fall;
    expect(e.fall).toBe(1);
    const up = make();
    up.knockDown(10, 0);
    run(up, time + rise + 0.1);
    up.takeDamage(999, "body");
    up.deadT = TROOPER.knockdown.fall;
    expect(up.fall).toBeLessThan(0.5);
  });
  test("the dead are not knocked down", () => {
    const e = make();
    e.takeDamage(999, "body");
    e.knockDown(0, 0);
    expect(e.down).toBe(false);
  });
});

describe("Enemy left behind", () => {
  const far = TROOPER.leash + 1;
  test("needs a move after lostTime beyond the leash without closing in; coming back resets the wait", () => {
    const e = make();
    expect(e.needsMove(far, 0.1)).toBe(false);
    expect(e.needsMove(far, TROOPER.lostTime)).toBe(false);
    expect(e.needsMove(10, 0.1)).toBe(false);
    expect(e.needsMove(far, TROOPER.lostTime)).toBe(false);
    expect(e.needsMove(far + 1, 0.2)).toBe(true);
  });
  test("one who is far but on his way is left alone", () => {
    const e = make();
    for (let d = TROOPER.leash + 80; d > TROOPER.leash; d -= 0.1) expect(e.needsMove(d, 0.05)).toBe(false);
  });
  test("being stuck needs a move at once", () => {
    const e = make();
    e.stuck = true;
    expect(e.needsMove(10, 0.01)).toBe(true);
  });
  test("a move keeps his wounds, clears the route and faces the target", () => {
    const e = make();
    e.takeDamage(30, "body");
    e.stuck = true;
    e.path = [{ x: 9, z: 9 }];
    e.place({ x: 5, z: 0 }, { x: 5, z: 50 });
    expect(e).toMatchObject({ x: 5, z: 0, yaw: 0, hp: TROOPER.health - 30, stuck: false, path: [] });
    expect(e.needsMove(10, 0.01)).toBe(false);
  });
});

describe("hitChance", () => {
  const c = TROOPER.hitChance;
  test("is capped at max up close", () => {
    expect(hitChance(TROOPER, 0)).toBe(c.max);
  });
  test("falls linearly with distance", () => {
    expect(hitChance(TROOPER, 20)).toBeCloseTo(c.base - 20 * c.perMetre);
  });
  test("never goes under min", () => {
    expect(hitChance(TROOPER, 1000)).toBe(c.min);
  });
  test("a target that is hard to hit is hit less often, at any distance", () => {
    for (const d of [0, 20, 1000]) {
      expect(hitChance(TROOPER, d, 0.05)).toBeCloseTo(hitChance(TROOPER, d) * 0.05);
    }
  });
});
