import * as THREE from "three";

// `rng` returns 0..1. Pass a seeded one (mulberry32) to make gameplay rolls repeatable in tests.
export const rand = (a: number, b: number, rng: () => number = Math.random) => a + rng() * (b - a);
export const randIn = (range: readonly [number, number], rng: () => number = Math.random) => rand(range[0], range[1], rng);

export const easeInOut = (t: number) => t * t * (3 - 2 * t);

// Seeded RNG: the same seed always gives the same sequence (repeatable layouts and tests).
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shortest signed turn from angle `from` to angle `to`, in (-PI, PI].
export function angleDiff(from: number, to: number): number {
  return THREE.MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}

// Turns `a` toward `b` by at most `maxStep` radians.
export function turnToward(a: number, b: number, maxStep: number): number {
  return a + THREE.MathUtils.clamp(angleDiff(a, b), -maxStep, maxStep);
}
