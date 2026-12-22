import type * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { KEYS, MOUSE } from "../config/player";

// Keyboard, mouse and pointer lock for first person. Bindings are in config/player.ts. It does
// nothing until `setActive(true)`. Mouse look is done by PointerLockControls on the camera.
// "Engaged" means the player is in control: here, the pointer is locked.

export type InputEvents = {
  onEngageChange: (engaged: boolean) => void;
  onTrigger: (down: boolean) => void; // left button. Pressed only while engaged; released at any time
  onAim: (on: boolean) => void; // right button down / up
  onReload: () => void;
};

export type MoveIntent = { forward: number; strafe: number; run: boolean }; // forward, strafe in -1..1, analog

// What the game needs from any input (mouse and keyboard here, touch in touch.ts).
export type Input = {
  setActive: (on: boolean) => void; // turning it off releases the pointer and forgets held keys
  engaged: () => boolean; // the player is in control (pointer locked)
  engage: () => void;
  release: () => void;
  intent: () => MoveIntent;
  dispose: () => void;
};

export function createInput(camera: THREE.Camera, dom: HTMLElement, events: InputEvents): Input {
  const controls = new PointerLockControls(camera, dom);
  const keys = new Set<string>();
  let active = false;
  const held = (codes: readonly string[]) => codes.some((c) => keys.has(c));

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active) return;
    keys.add(e.code);
    if (e.code === KEYS.reload && !e.repeat) events.onReload();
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
    else if (e.button === MOUSE.aim) events.onAim(true);
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === MOUSE.fire) events.onTrigger(false);
    else if (e.button === MOUSE.aim) events.onAim(false);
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
    intent: () => ({
      forward: (held(KEYS.forward) ? 1 : 0) - (held(KEYS.back) ? 1 : 0),
      strafe: (held(KEYS.right) ? 1 : 0) - (held(KEYS.left) ? 1 : 0),
      run: held(KEYS.run),
    }),
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("mouseup", onMouseUp);
      dom.removeEventListener("click", onClick);
      dom.removeEventListener("mousedown", onMouseDown);
      dom.removeEventListener("contextmenu", onContextMenu);
      controls.removeEventListener("lock", onLock);
      controls.removeEventListener("unlock", onUnlock);
      controls.dispose();
    },
  };
}
