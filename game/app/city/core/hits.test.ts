import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { createHitWorld } from "./hits";

const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));

describe("HitWorld", () => {
  test("solid objects are in both lists", () => {
    const h = createHitWorld();
    const wall = mesh();
    h.addSolid(wall);
    expect(h.solid).toContain(wall);
    expect(h.all).toContain(wall);
  });
  test("a hitbox is only in `all`, tagged, and damage reaches its owner", () => {
    const h = createHitWorld();
    const box = mesh();
    let got = 0;
    h.addHitbox(box, { part: "head", applyDamage: (n) => ((got += n), { head: true, killed: false }) });
    expect(h.solid).not.toContain(box);
    expect(h.all).toContain(box);
    expect(h.tagOf(box)?.part).toBe("head");
    expect(h.damage(box, 12)).toEqual({ head: true, killed: false });
    expect(got).toBe(12);
  });
  test("removing a hitbox untags it and drops it from `all`", () => {
    const h = createHitWorld();
    const box = mesh();
    h.addHitbox(box, { part: "body", applyDamage: () => ({ head: false, killed: false }) });
    h.removeHitbox(box);
    expect(h.all).not.toContain(box);
    expect(h.tagOf(box)).toBeUndefined();
    expect(h.damage(box, 5)).toBeNull();
  });
  test("damage on an untagged object does nothing", () => {
    const h = createHitWorld();
    const wall = mesh();
    h.addSolid(wall);
    expect(h.damage(wall, 5)).toBeNull();
  });
});
