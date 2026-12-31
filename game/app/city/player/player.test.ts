import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { EVASION_MAX } from "../config/enemies";
import { PLAYER } from "../config/player";
import { LEVELING } from "../config/progression";
import { Player } from "./player";
import { NO_IMPLANTS, statsAt } from "./stats";

const make = () => {
  const events = { damage: [] as [number, number][], heals: [] as number[], deaths: 0 };
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, PLAYER.eyeHeight, 2);
  const p = new Player(camera, { onDamage: (hp, amount) => events.damage.push([hp, amount]), onHeal: (hp) => events.heals.push(hp), onDeath: () => events.deaths++ });
  return { p, events, camera };
};

describe("Player", () => {
  test("damage lowers hp and reports it", () => {
    const { p, events } = make();
    p.takeDamage(30);
    expect(p.hp).toBe(PLAYER.hp - 30);
    expect(events.damage).toEqual([[PLAYER.hp - 30, 30]]);
    expect(events.deaths).toBe(0);
  });
  test("in a car, the car is the target and takes the damage", () => {
    const { p, events } = make();
    let taken = 0;
    p.ride = { position: new THREE.Vector3(50, 1, 60), takeDamage: (n) => (taken += n) };
    p.takeDamage(30);
    expect(taken).toBe(30);
    expect(p.hp).toBe(PLAYER.hp);
    expect(events.damage).toEqual([]);
    expect(p.position.x).toBe(50);
    expect(p.chest(new THREE.Vector3()).z).toBe(60);
  });
  test("armor removes its share of the damage", () => {
    const { p, events } = make();
    p.stats = { ...p.stats, armor: 0.25 };
    p.takeDamage(20);
    expect(p.hp).toBe(PLAYER.hp - 15);
    expect(events.damage).toEqual([[PLAYER.hp - 15, 15]]);
  });
  test("a crash hurts him in the car, less his armor; the car is not charged for it", () => {
    const { p, events } = make();
    let taken = 0;
    p.stats = { ...p.stats, armor: 0.25 };
    p.ride = { position: new THREE.Vector3(), takeDamage: (n) => (taken += n) };
    p.hurt(20);
    expect([p.hp, taken]).toEqual([PLAYER.hp - 15, 0]);
    p.hurt(1000);
    p.hurt(10);
    expect([p.hp, p.alive, events.deaths]).toEqual([0, false, 1]);
  });
  test("kill ignores the armor and the car he sits in", () => {
    const { p, events } = make();
    p.stats = { ...p.stats, armor: 0.5 };
    p.ride = { position: new THREE.Vector3(), takeDamage: () => {} };
    p.kill();
    p.kill();
    expect([p.hp, p.alive, events.deaths]).toEqual([0, false, 1]);
  });
  test("dies exactly once at zero, hp never negative", () => {
    const { p, events } = make();
    p.takeDamage(PLAYER.hp + 50);
    expect(p.hp).toBe(0);
    expect(p.alive).toBe(false);
    p.takeDamage(10);
    expect(events.deaths).toBe(1);
    expect(events.damage.length).toBe(1);
  });
  test("reset brings him back at full hp", () => {
    const { p } = make();
    p.takeDamage(PLAYER.hp);
    p.reset();
    expect(p.alive).toBe(true);
    expect(p.hp).toBe(PLAYER.hp);
  });
  test("a level-up raises the maximum and gives back a share of it, never more than he lacks", () => {
    const { p, events } = make();
    p.takeDamage(PLAYER.hp - 10);
    p.levelUp(3);
    const max = p.stats.maxHp;
    expect(max).toBeGreaterThan(PLAYER.hp);
    expect(p.hp).toBe(10 + max * LEVELING.heal);
    p.levelUp(3);
    expect(p.hp).toBe(max);
    expect(events.heals).toEqual([10 + max * LEVELING.heal, max]);
    p.reset();
    expect(p.stats.maxHp).toBe(PLAYER.hp);
  });
  test("a health card raises the maximum and gives the difference; the next levels keep it, a new run does not", () => {
    const { p } = make();
    p.takeDamage(60);
    p.addHealthCard();
    expect([p.stats.maxHp, p.hp]).toEqual([PLAYER.hp * 1.1, PLAYER.hp * 1.1 - 60]);
    p.addHealthCard();
    expect([p.stats.maxHp, p.hp]).toEqual([PLAYER.hp * 1.2, PLAYER.hp * 1.2 - 60]);
    p.levelUp(2);
    expect(p.stats).toEqual(statsAt(2, 2));
    p.reset();
    p.levelUp(2);
    expect(p.stats).toEqual(statsAt(2));
  });
  test("health comes back only after a while without a hit", () => {
    const { p } = make();
    const run = (s: number) => {
      for (let i = 0; i < s * 20; i++) p.update(0.05);
    };
    p.takeDamage(50);
    run(PLAYER.regen.delay - 1);
    p.takeDamage(10); // starts the wait again
    run(PLAYER.regen.delay - 1);
    expect(p.hp).toBe(PLAYER.hp - 60);
    run(3); // 1 s of waiting, 2 s of healing
    expect(p.hp).toBeCloseTo(PLAYER.hp - 60 + 2 * PLAYER.hp * PLAYER.regen.rate, 0);
    run(60);
    expect(p.hp).toBe(PLAYER.hp);
  });
  test("evasion follows the speed and stops at 1", () => {
    const { p } = make();
    p.update(0.05, PLAYER.runSpeed / 2);
    expect(p.evasion).toBe(0.5);
    p.update(0.05, PLAYER.runSpeed * 1.25);
    expect(p.evasion).toBe(1);
  });
  test("running halves the shots that hit him, surfing on a car leaves almost none", () => {
    const { p } = make();
    expect(p.hitShare).toBe(1);
    p.update(0.05, PLAYER.runSpeed);
    expect(p.hitShare).toBe(1 - EVASION_MAX);
    p.update(0.05, PLAYER.runSpeed, true);
    expect(p.hitShare).toBe(PLAYER.surf.hitShare);
    expect(p.hitShare).toBeLessThan(0.1);
    p.update(0.05, 0);
    expect(p.hitShare).toBe(1);
  });
  test("the armor implant holds through levels and health cards, until a run without it", () => {
    const { p } = make();
    p.reset({ ...NO_IMPLANTS, armor: 0.2, hands: 1.3 });
    p.takeDamage(100);
    expect(p.hp).toBeCloseTo(PLAYER.hp - 80);
    p.levelUp(3);
    p.addHealthCard();
    expect(p.stats).toEqual(statsAt(3, 1, { ...NO_IMPLANTS, armor: 0.2, hands: 1.3 }));
    p.reset();
    expect(p.stats).toEqual(statsAt(1));
  });
  test("nothing hurts him while he is invulnerable, and everything after", () => {
    const { p } = make();
    p.invulnerable = true;
    p.takeDamage(50);
    p.hurt(50);
    p.crush(0.7);
    expect(p.hp).toBe(PLAYER.hp);
    p.invulnerable = false;
    p.takeDamage(50);
    expect(p.hp).toBe(PLAYER.hp - 50);
  });
  test("the dead do not heal", () => {
    const { p } = make();
    p.takeDamage(PLAYER.hp);
    p.heal(50);
    p.update(100);
    expect(p.hp).toBe(0);
  });
  test("the chest is below the eye", () => {
    const { p } = make();
    const c = p.chest(new THREE.Vector3());
    expect(c.x).toBe(1);
    expect(c.z).toBe(2);
    expect(c.y).toBeCloseTo(PLAYER.eyeHeight - PLAYER.chestDrop);
  });
});
