import { describe, expect, test } from "bun:test";
import { createRam, type Job } from "./ram";

const job = (ram: number): Job => ({ target: {}, ram });
const all = () => true;

describe("RAM", () => {
  test("a hack takes as many seconds as its RAM, and takes effect only at the end", () => {
    const ram = createRam();
    const a = job(3);
    expect(ram.start(a)).toBe(true);
    expect(ram.update(2.9, all).done).toEqual([]);
    expect(ram.loads()[0].left).toBeCloseTo(0.1, 6);
    expect(ram.update(0.1, all).done).toEqual([a]);
    expect(ram.loads()).toEqual([]);
  });

  test("its RAM is taken while it loads and free again at once", () => {
    const ram = createRam();
    ram.start(job(3));
    expect(ram.free()).toBe(0);
    expect(ram.start(job(1))).toBe(false);
    ram.update(3, all);
    expect(ram.free()).toBe(3);
    expect(ram.start(job(3))).toBe(true);
  });

  test("two load side by side when they fit, each in its own time", () => {
    const ram = createRam();
    ram.reset(4);
    const [a, b] = [job(2), job(2)];
    ram.start(a);
    ram.update(1, all);
    expect(ram.start(b)).toBe(true);
    expect(ram.start(job(2))).toBe(false);
    expect(ram.update(1, all).done).toEqual([a]);
    expect(ram.update(1, all).done).toEqual([b]);
  });

  test("one target has one hack at a time", () => {
    const ram = createRam();
    ram.reset(6);
    const a = job(2);
    ram.start(a);
    expect(ram.start({ ...a })).toBe(false);
  });

  test("only the hack of a lost target is cancelled", () => {
    const ram = createRam();
    ram.reset(4);
    const [a, b] = [job(2), job(2)];
    ram.start(a);
    ram.start(b);
    expect(ram.update(2, (j) => j !== a)).toEqual({ done: [b], lost: [a] });
    expect(ram.free()).toBe(4);
  });

  test("faster RAM shortens the loading and occupies the same", () => {
    const ram = createRam();
    ram.reset(3, 2);
    ram.start(job(3));
    expect(ram.free()).toBe(0);
    expect(ram.loads()[0].left).toBeCloseTo(1.5, 6);
    expect(ram.update(1.5, all).done.length).toBe(1);
  });
});
