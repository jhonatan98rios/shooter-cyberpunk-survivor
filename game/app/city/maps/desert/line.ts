import { HALF } from "./dunes";
import { dunes } from "./plan";

// The line around the desert, where the city stopped caring: posts with two cables, and a red light on every other one.
// Pure. Units: metres.

export type P3 = { x: number; y: number; z: number };
export const POST = { every: 25, height: 4.2 };

export const POSTS: P3[] = (() => {
  const posts: P3[] = [];
  const side = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / POST.every);
    for (let i = 0; i < n; i++) {
      const [x, z] = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
      posts.push({ x, y: dunes(x, z), z });
    }
  };
  const { x, z } = HALF;
  side(-x, -z, x, -z);
  side(x, -z, x, z);
  side(x, z, -x, z);
  side(-x, z, -x, -z);
  return posts;
})();
