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

describe("blast", () => {
  const at = (x: number) => {
    const o = new THREE.Object3D();
    o.position.x = x;
    return o;
  };
  test("hurts everybody in range once, less towards the edge, and survives a death removing hitboxes", () => {
    const hits = createHitWorld();
    const taken: Record<string, number[]> = { near: [], far: [], out: [] };
    const shoves: Record<string, number | undefined> = {};
    for (const [name, x] of [["near", 0], ["far", 5], ["out", 5.1]] as const) {
      const body = at(x);
      const head = at(x);
      const tag = (part: "body" | "head") => ({
        part,
        applyDamage: (n: number, push?: { x: number; z: number }) => {
          taken[name].push(n);
          shoves[name] = push?.x;
          hits.removeHitbox(body);
          hits.removeHitbox(head);
          return { head: false, killed: true };
        },
      });
      hits.addHitbox(body, tag("body"));
      hits.addHitbox(head, tag("head"));
    }
    expect(hits.blast(new THREE.Vector3(), { radius: 5, damage: 100, push: 10 })).toHaveLength(2);
    expect(taken.near).toEqual([100]);
    expect(taken.far[0]).toBeCloseTo(30);
    expect(taken.out).toEqual([]);
    expect(shoves.far).toBeCloseTo(3);
  });
  test("what a missile flew into takes all the damage, however far its middle is; the one beside it does not", () => {
    const hits = createHitWorld();
    const taken: number[] = [];
    const [struck, beside] = [at(2.5), at(-2.5)];
    for (const o of [struck, beside]) hits.addHitbox(o, { part: "body", applyDamage: (n) => (taken.push(n), null) });
    hits.blast(new THREE.Vector3(), { radius: 5, damage: 100, push: 0 }, struck);
    expect(taken[0]).toBe(100);
    expect(taken[1]).toBeCloseTo(65);
  });
});
