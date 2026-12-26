import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { PLAYER, TOUCH } from "../config/player";
import { createTouchInput, type PedalsHeld, type Toggles, type TouchInput } from "./touch";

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

let eyes = false; // he has the implant that uses aim pressed twice
let made: TouchInput[] = [];
let dom: EventTarget;
let camera: THREE.PerspectiveCamera;
let log: { fire: boolean[]; reload: number; hack: number; jump: number; dash: number; crouch: number; aim: boolean[]; engaged: boolean[]; startTaps: number; toggles: Toggles[]; pedals: PedalsHeld[] };
const make = () => {
  const input = createTouchInput(camera, dom as HTMLElement, {
    onEngageChange: (on) => log.engaged.push(on),
    onTrigger: (down) => log.fire.push(down),
    onAim: (on) => log.aim.push(on),
    onReload: () => log.reload++,
    onCrouch: () => log.crouch++,
    onInteract: () => {},
    onHack: () => log.hack++,
    onJump: () => log.jump++,
    onAimTwice: () => eyes,
    onDash: () => log.dash++,
    onSlot: () => {},
    onCycle: () => {},
    onStartTap: () => log.startTaps++,
    onToggles: (t) => log.toggles.push(t),
    onPedals: (p) => log.pedals.push(p),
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
  log = { fire: [], reload: 0, hack: 0, jump: 0, dash: 0, crouch: 0, aim: [], engaged: [], startTaps: 0, toggles: [], pedals: [] };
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
  test("aim twice in a row ends up aiming, but only with the implant", () => {
    for (eyes of [true, false])
      for (const before of [false, true]) {
        const input = make();
        down(1, 100, 500);
        if (before) input.toggleAim();
        const waited = performance.now() + PLAYER.eyes.tap * 1000 + 5;
        while (before && performance.now() < waited);
        input.toggleAim();
        input.toggleAim();
        expect(input.toggles().aim).toBe(eyes || before);
        input.release();
      }
  });
  test("the start tap is reported when that finger lifts, and only then", () => {
    make();
    down(1, 100, 500);
    expect(log.startTaps).toBe(0);
    up(1);
    down(2, 100, 500);
    up(2);
    expect(log.startTaps).toBe(1);
  });
  test("a cancelled start tap is not reported", () => {
    make();
    down(1, 100, 500);
    win.dispatchEvent(ptr("pointercancel", 1, 0, 0));
    up(1);
    expect(log.startTaps).toBe(0);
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
  test("crouch turns run off, and does nothing while paused", () => {
    const input = make();
    input.crouch();
    expect(log.crouch).toBe(0);
    input.engage();
    input.toggleRun();
    input.crouch();
    expect(log.crouch).toBe(1);
    expect(input.toggles().run).toBe(false);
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
    input.hack();
    input.jump();
    input.toggleAim();
    expect([log.fire.length, log.reload, log.hack, log.jump, log.aim.length]).toEqual([0, 0, 0, 0, 0]);
    input.engage();
    input.hack();
    input.jump();
    expect([log.hack, log.jump]).toEqual([1, 1]);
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

describe("touch driving", () => {
  const drive = () => {
    const input = make();
    input.engage();
    input.setDriving(true);
    return input;
  };
  test("the stick only steers: dragging up or down neither drives nor weakens the turn", () => {
    const input = drive();
    down(1, 200, 500);
    move(1, 200, 400);
    expect(input.intent()).toMatchObject({ forward: 0, strafe: 0 });
    move(1, 200 + TOUCH.stickRadius, 500 + TOUCH.stickRadius);
    expect(input.intent().forward).toBe(0);
    expect(input.intent().strafe).toBeCloseTo(1, 6);
  });
  test("gas and steering work at the same time, and the gas finger does not turn the view", () => {
    const input = drive();
    down(1, 200, 500);
    input.pedalPress("gas", 2);
    move(1, 200 - TOUCH.stickRadius, 500);
    move(2, 700, 300);
    expect(input.intent().forward).toBe(1);
    expect(input.intent().strafe).toBeCloseTo(-1, 6);
    expect(camera.rotation.y).toBe(0);
    up(1);
    expect(input.intent()).toMatchObject({ forward: 1, strafe: 0 });
    up(2);
    expect(input.intent().forward).toBe(0);
    expect(log.pedals).toEqual([{ gas: true, reverse: false }, { gas: false, reverse: false }]);
  });
  test("reverse wins over gas, and lifting it goes back to gas", () => {
    const input = drive();
    input.pedalPress("gas", 2);
    input.pedalPress("reverse", 3);
    expect(input.intent().forward).toBe(-1);
    up(3);
    expect(input.intent().forward).toBe(1);
  });
  test("a pause, a lost focus and getting out let go of the pedals", () => {
    const input = drive();
    const stops = [
      () => { input.release(); input.engage(); },
      () => win.dispatchEvent(new Event("blur")),
      () => { input.setDriving(false); input.setDriving(true); },
    ];
    for (const stop of stops) {
      input.pedalPress("gas", 2);
      expect(input.intent().forward).toBe(1);
      stop();
      expect(input.intent().forward).toBe(0);
      expect(log.pedals.at(-1)).toEqual({ gas: false, reverse: false });
    }
  });
  test("getting in or out starts the held stick from its centre, still under the finger", () => {
    const input = make();
    input.engage();
    down(1, 200, 500);
    move(1, 200, 500 - TOUCH.stickRadius);
    input.toggleRun();
    input.toggleAim();
    input.setDriving(true);
    expect(input.intent()).toEqual({ forward: 0, strafe: 0, run: false });
    expect(input.toggles()).toEqual({ aim: false, run: false });
    move(1, 200 + TOUCH.stickRadius, 500);
    expect(input.intent().strafe).toBeCloseTo(1, 6);
    input.setDriving(false);
    expect(input.intent()).toMatchObject({ forward: 0, strafe: 0 });
  });
  test("pedals do nothing on foot", () => {
    const input = make();
    input.engage();
    input.pedalPress("gas", 2);
    expect(input.intent().forward).toBe(0);
    expect(log.pedals).toEqual([]);
  });
});

describe("the Run button pressed twice", () => {
  test("dashes and leaves running as it was", () => {
    const input = make();
    input.toggleRun();
    input.toggleRun();
    expect(log.dash).toBe(0); // not playing yet
    input.engage();
    input.toggleRun();
    expect(input.toggles().run).toBe(true);
    expect(log.dash).toBe(0);
    input.toggleRun();
    expect(input.toggles().run).toBe(false);
    expect(log.dash).toBe(1);
  });
});
