import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { TOUCH } from "../config/player";
import { createTouchInput, type Toggles, type TouchInput } from "./touch";

// No DOM in bun: window and document are plain EventTargets, pointer events are Events with the
// fields touch.ts reads.
const W = 1000;
const g = globalThis as Record<string, unknown>;
const saved = { window: g.window, document: g.document };
const win = Object.assign(new EventTarget(), { innerWidth: W });
const doc = Object.assign(new EventTarget(), { hidden: false });
g.window = win;
g.document = doc;
afterAll(() => {
  g.window = saved.window;
  g.document = saved.document;
});

const ptr = (type: string, pointerId: number, clientX: number, clientY: number) => {
  const e = new Event(type, { cancelable: true });
  return Object.assign(e, { pointerId, clientX, clientY });
};

let made: TouchInput[] = [];
let dom: EventTarget;
let camera: THREE.PerspectiveCamera;
let log: { fire: boolean[]; reload: number; aim: boolean[]; engaged: boolean[]; toggles: Toggles[] };
const make = () => {
  const input = createTouchInput(camera, dom as HTMLElement, {
    onEngageChange: (on) => log.engaged.push(on),
    onTrigger: (down) => log.fire.push(down),
    onAim: (on) => log.aim.push(on),
    onReload: () => log.reload++,
    onInteract: () => {},
    onSlot: () => {},
    onCycle: () => {},
    onToggles: (t) => log.toggles.push(t),
  });
  input.setActive(true);
  made.push(input);
  return input;
};
const down = (id: number, x: number, y: number) => dom.dispatchEvent(ptr("pointerdown", id, x, y));
const move = (id: number, x: number, y: number) => win.dispatchEvent(ptr("pointermove", id, x, y));
const up = (id: number) => win.dispatchEvent(ptr("pointerup", id, 0, 0));

beforeEach(() => {
  dom = new EventTarget();
  camera = new THREE.PerspectiveCamera();
  camera.rotation.set(0, 0, 0, "YXZ");
  log = { fire: [], reload: 0, aim: [], engaged: [], toggles: [] };
});

afterEach(() => {
  made.forEach((i) => i.dispose()); // they listen on the shared window and document
  made = [];
});

describe("touch input", () => {
  test("the first tap only engages", () => {
    const input = make();
    down(1, 100, 500);
    expect(input.engaged()).toBe(true);
    expect(input.stick.id).toBe(-1);
    expect(log.engaged).toEqual([true]);
  });
  test("left side starts the stick where the finger lands, up walks forward", () => {
    const input = make();
    input.engage();
    down(1, 200, 500);
    expect([input.stick.baseX, input.stick.baseY]).toEqual([200, 500]);
    move(1, 200, 500 - TOUCH.stickRadius);
    expect(input.intent().forward).toBeCloseTo(1, 6);
    up(1);
    expect(input.intent().forward).toBe(0);
  });
  test("right side turns the view; stick and look work at the same time", () => {
    const input = make();
    input.engage();
    down(1, 200, 500);
    down(2, 800, 400);
    move(1, 200 + TOUCH.stickRadius, 500);
    move(2, 900, 400); // drag right: turn right
    expect(input.intent().strafe).toBeCloseTo(1, 6);
    expect(camera.rotation.y).toBeCloseTo(-100 * TOUCH.lookSpeed, 6);
  });
  test("aim slows the look and turns run off", () => {
    const input = make();
    input.engage();
    input.toggleRun();
    input.toggleAim();
    expect(input.toggles()).toEqual({ aim: true, run: false });
    expect(log.aim).toEqual([true]);
    down(2, 800, 400);
    move(2, 900, 400);
    expect(camera.rotation.y).toBeCloseTo(-100 * TOUCH.lookSpeed * TOUCH.aimLookScale, 6);
  });
  test("lifting the stick turns run off", () => {
    const input = make();
    input.engage();
    down(1, 200, 500);
    input.toggleRun();
    expect(input.intent().run).toBe(true);
    up(1);
    expect(input.intent().run).toBe(!TOUCH.runStopsOnRelease);
  });
  test("the trigger is released when that finger lifts, when the game pauses and when the page loses focus", () => {
    const input = make();
    input.engage();
    input.firePress(5, 900, 600);
    up(3); // another finger
    expect(log.fire).toEqual([true]);
    up(5);
    expect(log.fire).toEqual([true, false]);
    input.firePress(6, 900, 600);
    input.release();
    input.engage();
    input.firePress(7, 900, 600);
    win.dispatchEvent(new Event("blur"));
    expect(log.fire).toEqual([true, false, true, false, true, false]);
  });
  test("fire fires and the same finger then turns the view", () => {
    const input = make();
    input.engage();
    input.firePress(5, 900, 600);
    move(5, 900, 500); // drag up: look up
    expect(log.fire).toEqual([true]);
    expect(camera.rotation.x).toBeCloseTo(100 * TOUCH.lookSpeed, 6);
  });
  test("buttons do nothing until engaged", () => {
    const input = make();
    input.firePress(5, 900, 600);
    input.reload();
    input.toggleAim();
    expect([log.fire.length, log.reload, log.aim.length]).toEqual([0, 0, 0]);
  });
  test("release and a hidden page drop the fingers and the toggles", () => {
    const input = make();
    input.engage();
    down(1, 200, 500);
    move(1, 200, 400);
    input.toggleAim();
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    doc.hidden = false;
    expect(input.engaged()).toBe(false);
    expect(input.intent().forward).toBe(0);
    expect(input.toggles()).toEqual({ aim: false, run: false });
    expect(log.aim).toEqual([true, false]);
  });
  test("turned off, it ignores fingers", () => {
    const input = make();
    input.setActive(false);
    down(1, 200, 500);
    expect(input.engaged()).toBe(false);
  });
});
