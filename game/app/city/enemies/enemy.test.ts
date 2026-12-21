import { describe, expect, test } from "bun:test";
import { POLICE } from "../config/enemies";
import { mulberry32 } from "../core/math";
import { Enemy, hitChance } from "./enemy";

const make = () => new Enemy(POLICE, 0, mulberry32(1));

describe("Enemy.takeDamage", () => {
  test("a body shot hurts without killing", () => {
    const e = make();
    expect(e.takeDamage(40, "body")).toEqual({ head: false, killed: false });
    expect(e.hp).toBe(POLICE.health - 40);
  });
  test("a head shot multiplies the damage", () => {
    const e = make();
    e.takeDamage(20, "head");
    expect(e.hp).toBe(POLICE.health - 20 * POLICE.headMul);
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
    expect(e.shootT).toBe(POLICE.hitReaction);
    e.shootT = 0.1;
    e.takeDamage(1, "body");
    expect(e.shootT).toBe(0.1);
  });
});

describe("Enemy.shotDone", () => {
  test("a fired shot resets the timer inside the jitter band and raises the aim pose", () => {
    const e = make();
    e.shotDone(true);
    expect(e.shootT).toBeGreaterThanOrEqual(POLICE.shotInterval * POLICE.shotJitter[0]);
    expect(e.shootT).toBeLessThanOrEqual(POLICE.shotInterval * POLICE.shotJitter[1]);
    expect(e.aimT).toBe(POLICE.aimPose);
  });
  test("a blocked shot retries soon and does not raise the aim pose", () => {
    const e = make();
    e.shotDone(false);
    expect(e.shootT).toBe(POLICE.blockedRetry);
    expect(e.aimT).toBe(0);
  });
  test("the same seed gives the same first-shot delay", () => {
    expect(new Enemy(POLICE, 0, mulberry32(9)).shootT).toBe(new Enemy(POLICE, 0, mulberry32(9)).shootT);
  });
});

describe("Enemy.clip", () => {
  test("idle, walk and the shooting variants", () => {
    const e = make();
    expect(e.clip(true)).toBe("idle");
    e.moving = true;
    expect(e.clip(true)).toBe("walk");
    e.aimT = 1;
    expect(e.clip(true)).toBe("fireWalk");
    e.moving = false;
    expect(e.clip(true)).toBe("fireIdle");
  });
  test("stops the shooting pose when the target is dead", () => {
    const e = make();
    e.aimT = 1;
    expect(e.clip(false)).toBe("idle");
  });
});

describe("Enemy fall and respawn", () => {
  test("falls from 0 to 1 over deathFall and stays at 1", () => {
    const e = make();
    expect(e.fall).toBe(0);
    e.deadT = POLICE.deathFall / 2;
    expect(e.fall).toBeCloseTo(0.25);
    e.deadT = POLICE.deathFall * 10;
    expect(e.fall).toBe(1);
  });
  test("respawns only when dead for longer than respawnDelay", () => {
    const e = make();
    e.deadT = 100;
    expect(e.shouldRespawn).toBe(false); // alive
    e.dead = true;
    e.deadT = POLICE.respawnDelay - 0.1;
    expect(e.shouldRespawn).toBe(false);
    e.deadT = POLICE.respawnDelay + 0.1;
    expect(e.shouldRespawn).toBe(true);
  });
});

describe("hitChance", () => {
  const c = POLICE.hitChance;
  test("is capped at max up close", () => {
    expect(hitChance(POLICE, 0)).toBe(c.max);
  });
  test("falls linearly with distance", () => {
    expect(hitChance(POLICE, 20)).toBeCloseTo(c.base - 20 * c.perMetre);
  });
  test("never goes under min", () => {
    expect(hitChance(POLICE, 1000)).toBe(c.min);
  });
});
