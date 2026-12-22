import { expect, test } from "bun:test";
import { createPerf } from "./perf";

test("averages the frames since the last sample and keeps the worst one", () => {
  const p = createPerf();
  p.frame(10, 4);
  p.frame(30, 8);
  expect(p.sample()).toEqual({ fps: 50, frameMs: 20, worstMs: 30, cpuMs: 6 });
  expect(p.sample()).toEqual({ fps: 0, frameMs: 0, worstMs: 0, cpuMs: 0 }); // starts over
});
