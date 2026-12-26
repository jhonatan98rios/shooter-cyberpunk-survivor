import type * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { KEYS, MOUSE, PLAYER, WHEEL_PAUSE } from "../config/player";
import { createDoubleTap } from "./double-tap";

// Keyboard, mouse and pointer lock for first person. Bindings are in config/player.ts. It does
// nothing until `setActive(true)`. Mouse look is done by PointerLockControls on the camera.
// "Engaged" means the player is in control: here, the pointer is locked.

export type InputEvents = {
  onEngageChange: (engaged: boolean) => void;
  onTrigger: (down: boolean) => void; // left button. Pressed only while engaged; released at any time
  onAim: (on: boolean) => void; // right button down / up
  onAimTwice: () => boolean; // it was pressed twice in a row, after the onAim of the second press. True: he has something that uses it
  onReload: () => void;
  onCrouch: () => void; // down, or up again
  onJump: () => void;
  onDash: () => void; // run pressed twice
  onInteract: () => void; // get into a car, get out
  onHack: () => void; // what is under the crosshair
  onSlot: (index: number) => void; // a number key: weapon slot, from 0
  onCycle: (step: 1 | -1) => void; // mouse wheel: next or previous weapon
};

export type MoveIntent = { forward: number; strafe: number; run: boolean; brake?: boolean }; // brake: the handbrake of a car. forward, strafe in -1..1, analog

// What the game needs from any input (mouse and keyboard here, touch in touch.ts).
export type Input = {
  setActive: (on: boolean) => void; // turning it off releases the pointer and forgets held keys
  engaged: () => boolean; // the player is in control (pointer locked)
  engage: () => void;
  release: () => void;
  intent: () => MoveIntent;
  setLookScale: (k: number) => void; // slows the view down through a scope; 1 is normal
  dispose: () => void;
};

export function createInput(camera: THREE.Camera, dom: HTMLElement, events: InputEvents): Input {
  const controls = new PointerLockControls(camera, dom);
  const keys = new Set<string>();
  let active = false;
  const runTwice = createDoubleTap(PLAYER.dash.tap);
  const aimTwice = createDoubleTap(PLAYER.eyes.tap);
  const held = (codes: readonly string[]) => codes.some((c) => keys.has(c));

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active) return;
    keys.add(e.code);
    if (e.code === KEYS.reload && !e.repeat) events.onReload();
    if (e.code === KEYS.crouch && !e.repeat && controls.isLocked) events.onCrouch();
    if (e.code === KEYS.jump && !e.repeat && controls.isLocked) events.onJump();
    if ((KEYS.run as readonly string[]).includes(e.code) && !e.repeat && controls.isLocked && runTwice(e.timeStamp)) events.onDash();
    if (e.code === KEYS.interact && !e.repeat && controls.isLocked) events.onInteract();
    if (e.code === KEYS.hack && !e.repeat && controls.isLocked) events.onHack();
    const slot = (KEYS.slots as readonly string[]).indexOf(e.code);
    if (slot >= 0 && !e.repeat) events.onSlot(slot);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => {
    keys.clear();
    events.onTrigger(false);
  };
  const onClick = () => {
    if (active && !controls.isLocked) controls.lock();
  };
  const onMouseDown = (e: MouseEvent) => {
    if (!active || !controls.isLocked) return;
    if (e.button === MOUSE.fire) events.onTrigger(true);
    else if (e.button === MOUSE.aim) {
      events.onAim(true);
      if (aimTwice(e.timeStamp)) events.onAimTwice();
    }
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === MOUSE.fire) events.onTrigger(false);
    else if (e.button === MOUSE.aim) events.onAim(false);
  };
  let wheelAt = 0;
  const onWheel = (e: WheelEvent) => {
    if (!active || !controls.isLocked || e.deltaY === 0 || e.timeStamp - wheelAt < WHEEL_PAUSE) return;
    wheelAt = e.timeStamp;
    events.onCycle(e.deltaY > 0 ? 1 : -1);
  };
  const onContextMenu = (e: Event) => e.preventDefault();
  const onLock = () => events.onEngageChange(true);
  const onUnlock = () => {
    keys.clear();
    events.onTrigger(false);
    events.onEngageChange(false);
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("mouseup", onMouseUp);
  dom.addEventListener("click", onClick);
  dom.addEventListener("mousedown", onMouseDown);
  dom.addEventListener("wheel", onWheel, { passive: true });
  dom.addEventListener("contextmenu", onContextMenu);
  controls.addEventListener("lock", onLock);
  controls.addEventListener("unlock", onUnlock);

  return {
    setActive(on) {
      active = on;
      if (!on) {
        keys.clear();
        if (controls.isLocked) controls.unlock();
      }
    },
    engaged: () => controls.isLocked,
    engage: () => controls.lock(),
    release: () => controls.unlock(),
    setLookScale(k) {
      controls.pointerSpeed = k;
    },
    intent: () => ({
      forward: (held(KEYS.forward) ? 1 : 0) - (held(KEYS.back) ? 1 : 0),
      strafe: (held(KEYS.right) ? 1 : 0) - (held(KEYS.left) ? 1 : 0),
      run: held(KEYS.run),
      brake: held(KEYS.handbrake),
    }),
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("mouseup", onMouseUp);
      dom.removeEventListener("click", onClick);
      dom.removeEventListener("mousedown", onMouseDown);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("contextmenu", onContextMenu);
      controls.removeEventListener("lock", onLock);
      controls.removeEventListener("unlock", onUnlock);
      controls.dispose();
    },
  };
}
