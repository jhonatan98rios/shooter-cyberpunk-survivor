import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LOTS } from "../maps/downtown/plan";
import { DESERT } from "../maps/desert";
import { SUBURB } from "../maps/suburb";
import { gameFiles, preload } from "./preload";

const app = join(import.meta.dir, "../..");
const realFetch = globalThis.fetch;
const GAME_FILES = gameFiles(LOTS);
const EVERY_FILE = [...new Set([...GAME_FILES, ...gameFiles([...SUBURB.lots, ...SUBURB.props!], SUBURB.parkedCars().map((c) => c.type), SUBURB.foes), ...gameFiles(DESERT.props!, DESERT.parkedCars().map((c) => c.type), DESERT.foes)])];
const settle = () => new Promise((r) => setTimeout(r, 5));

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("the list of files", () => {
  test("every file exists, once", () => {
    expect(EVERY_FILE.filter((f) => !existsSync(join(app, "../public", f)))).toEqual([]);
    expect(new Set(GAME_FILES).size).toBe(GAME_FILES.length);
  });

  test("no model written in the city's code is missing", () => {
    const code = readdirSync(join(app, "city"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    const named = code.flatMap((f) => [...readFileSync(join(app, "city", f), "utf8").matchAll(/"(\/[\w/.-]+\.glb)"/g)].map((m) => m[1]));
    expect(named.length).toBeGreaterThan(10);
    expect(named.filter((f) => !EVERY_FILE.includes(f))).toEqual([]);
  });
});

test("a map downloads the models of its own buildings only", () => {
  const files = gameFiles(LOTS.filter((l) => l.asset === "bank"));
  const left = GAME_FILES.filter((f) => !files.includes(f));
  expect(files.filter((f) => /bank/.test(f))).toEqual(["/3D/cyberpunk_bank_v2.glb", "/buildings/bank/collapse.glb"]);
  expect(left.length).toBe(20); // the other 10 models, whole and fractured
});

describe("preload", () => {
  const fake = () => {
    const asked: string[] = [];
    const finish: (() => void)[] = [];
    globalThis.fetch = ((url: string) => {
      asked.push(url);
      return new Promise((r) => finish.push(() => r(new Response("x"))));
    }) as unknown as typeof fetch;
    return { asked, next: async () => (finish.shift()?.(), await settle()) };
  };

  test("a few at a time, and none twice", async () => {
    const files = ["a1", "a2", "a3", "a4", "a5"];
    const net = fake();
    preload(files);
    expect(net.asked).toEqual(files.slice(0, 4));
    for (let i = 0; i < 5; i++) await net.next();
    expect(net.asked).toEqual(files);
    preload(files);
    expect(net.asked).toEqual(files);
  });

  test("stopped: no new download starts", async () => {
    const net = fake();
    preload(["b1", "b2", "b3", "b4", "b5"])();
    for (let i = 0; i < 4; i++) await net.next();
    expect(net.asked.length).toBe(4);
  });
});
