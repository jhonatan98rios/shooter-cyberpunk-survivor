import { afterEach, beforeEach, expect, test } from "bun:test";
import * as THREE from "three";
import { createInput, type Input } from "./input";

// No DOM in bun: window, document and the canvas are plain EventTargets, with what PointerLockControls reads.
const g = globalThis as Record<string, unknown>;
const before = g.window;
let win: EventTarget;
let doc: EventTarget & { pointerLockElement: unknown };
let dom: EventTarget;
let input: Input;
let dashes: number;
let aims: string[];

beforeEach(() => {
  g.window = win = new EventTarget();
  doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, exitPointerLock: () => {} });
  dom = Object.assign(new EventTarget(), { ownerDocument: doc, style: {} });
  dashes = 0;
  aims = [];
  const none = () => {};
  input = createInput(new THREE.PerspectiveCamera(), dom as unknown as HTMLElement, {
    onEngageChange: none, onTrigger: none, onAim: (on) => aims.push(on ? "on" : "off"), onReload: none, onCrouch: none, onJump: none, onInteract: none, onHack: none, onSlot: none, onCycle: none,
    onAimTwice: () => !!aims.push("twice"), onDash: () => dashes++,
  });
  input.setActive(true);
  doc.pointerLockElement = dom;
  doc.dispatchEvent(new Event("pointerlockchange"));
});
afterEach(() => {
  input.dispose();
  g.window = before;
});

const key = (type: "keydown" | "keyup", code: string, at: number, repeat = false) => {
  const e = Object.assign(new Event(type), { code, repeat });
  Object.defineProperty(e, "timeStamp", { value: at });
  win.dispatchEvent(e);
};

test("Shift twice in a row dashes; once, held down, or slowly it only runs", () => {
  expect(input.engaged()).toBe(true);
  key("keydown", "ShiftLeft", 0);
  key("keydown", "ShiftLeft", 100, true); // the keyboard repeats a held key
  expect(input.intent().run).toBe(true);
  key("keyup", "ShiftLeft", 600);
  key("keydown", "ShiftLeft", 1000);
  key("keyup", "ShiftLeft", 1050);
  expect(dashes).toBe(0);
  key("keydown", "ShiftLeft", 1200);
  expect(dashes).toBe(1);
  expect(input.intent().run).toBe(true);
});

test("the right button twice in a row is told after the second press, which still aims", () => {
  const mouse = (target: EventTarget, type: string, at: number) => {
    const e = Object.assign(new Event(type), { button: 2 });
    Object.defineProperty(e, "timeStamp", { value: at });
    target.dispatchEvent(e);
  };
  for (const at of [0, 1000, 1200]) {
    mouse(dom, "mousedown", at);
    if (at < 1200) mouse(win, "mouseup", at + 50);
  }
  expect(aims).toEqual(["on", "off", "on", "off", "on", "twice"]);
});
