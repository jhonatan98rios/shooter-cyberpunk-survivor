import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { enterFullscreen, enterLandscape, followRotation } from "./landscape";

// No DOM in bun: only the parts of document and screen that landscape.ts reads.
const g = globalThis as Record<string, unknown>;
const saved = { document: g.document, screen: g.screen };
afterAll(() => {
  g.document = saved.document;
  g.screen = saved.screen;
});

let calls: string[];
let refuse: boolean;
let doc: { fullscreenElement: unknown; documentElement: { requestFullscreen?: () => Promise<void> }; exitFullscreen: () => Promise<void> };
let orientation: EventTarget & { type: string; lock: (o: string) => Promise<void> };
const turn = (type: string) => {
  orientation.type = type;
  orientation.dispatchEvent(new Event("change"));
};

beforeEach(() => {
  calls = [];
  refuse = false;
  doc = {
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: async () => {
        calls.push("enter");
        if (refuse) throw new TypeError("refused");
        doc.fullscreenElement = doc.documentElement;
      },
    },
    exitFullscreen: async () => {
      calls.push("exit");
      doc.fullscreenElement = null;
    },
  };
  orientation = Object.assign(new EventTarget(), {
    type: "portrait-primary",
    lock: async (o: string) => {
      calls.push(`lock ${o}`);
    },
  });
  g.document = doc;
  g.screen = { orientation };
});

describe("landscape", () => {
  test("turning to landscape enters fullscreen without locking, turning upright leaves it", () => {
    const stop = followRotation();
    turn("landscape-primary");
    turn("landscape-secondary"); // flipped over: still fullscreen
    expect(calls).toEqual(["enter"]);
    turn("portrait-primary");
    expect(calls).toEqual(["enter", "exit"]);
    stop();
    turn("landscape-primary");
    expect(calls).toEqual(["enter", "exit"]);
  });
  test("a refused request does not throw and can be asked again", async () => {
    refuse = true;
    await enterFullscreen();
    refuse = false;
    await enterFullscreen();
    expect(calls).toEqual(["enter", "enter"]);
    expect(doc.fullscreenElement).not.toBeNull();
  });
  test("the rotate screen enters fullscreen, then locks", async () => {
    await enterLandscape();
    expect(calls).toEqual(["enter", "lock landscape"]);
  });
  test("without the browser APIs nothing happens", async () => {
    doc.documentElement = {};
    g.screen = {};
    followRotation()();
    await enterLandscape();
    expect(calls).toEqual([]);
  });
});
