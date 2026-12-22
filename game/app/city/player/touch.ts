import type * as THREE from "three";
import { TOUCH } from "../config/player";
import type { Input, InputEvents, MoveIntent } from "./input";
import { createStick, look, stickEnd, stickMove, stickStart, type Stick } from "./stick";

// Touch input for first person (phones, tablets). Same Input as the mouse one, plus the buttons the
// on-screen controls call. Pointer Events, several fingers at once, each tracked by pointerId:
// - a finger landing on the left part of the screen starts the move stick where it lands (stick.ts);
// - a finger landing anywhere else on the game surface turns the view while it drags;
// - the fire button holds the trigger until that finger lifts, and turns the view with it (firePress).
// "Engaged" means playing: set by a tap on the game surface (or engage()), cleared by release(),
// by turning the input off, and when the page is hidden.

export type Toggles = { aim: boolean; run: boolean };

export type TouchEvents = InputEvents & {
  onToggles: (t: Toggles) => void;
};

export type TouchInput = Input & {
  stick: Readonly<Stick>; // for drawing: id is -1 while no finger holds it
  firePress: (pointerId: number, x: number, y: number) => void;
  reload: () => void;
  interact: () => void;
  toggleAim: () => void;
  toggleRun: () => void;
  toggles: () => Toggles;
};

const STICK = { radius: TOUCH.stickRadius, deadzone: TOUCH.stickDeadzone, follow: TOUCH.stickFollow };

export function createTouchInput(camera: THREE.Camera, dom: HTMLElement, events: TouchEvents): TouchInput {
  let active = false;
  let engaged = false;
  let lookScale = 1;
  const stick = createStick();
  const view = { id: -1, x: 0, y: 0 }; // the finger turning the view
  let fireId = -1; // the finger holding the fire button
  const tg: Toggles = { aim: false, run: false };

  const emitToggles = () => events.onToggles({ ...tg });
  const setAim = (on: boolean) => {
    if (tg.aim === on) return;
    tg.aim = on;
    if (on && TOUCH.runStopsOnAim) tg.run = false;
    events.onAim(on);
    emitToggles();
  };
  const setRun = (on: boolean) => {
    if (tg.run === on) return;
    tg.run = on;
    emitToggles();
  };

  const fireEnd = () => {
    if (fireId === -1) return;
    fireId = -1;
    events.onTrigger(false);
  };
  const dropFingers = () => {
    stickEnd(stick);
    view.id = -1;
    fireEnd();
  };
  const reset = () => {
    dropFingers();
    setAim(false);
    setRun(false);
  };
  const setEngaged = (on: boolean) => {
    if (on === engaged) return;
    engaged = on;
    if (!on) reset();
    events.onEngageChange(on);
  };

  const startView = (id: number, x: number, y: number) => {
    if (view.id !== -1) return;
    view.id = id;
    view.x = x;
    view.y = y;
  };

  const onDown = (e: PointerEvent) => {
    if (!active) return;
    e.preventDefault();
    if (!engaged) {
      setEngaged(true); // the first tap only starts playing
      return;
    }
    if (e.clientX < window.innerWidth * TOUCH.stickZone) {
      if (stick.id === -1) stickStart(stick, e.pointerId, e.clientX, e.clientY);
    } else startView(e.pointerId, e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (!engaged) return;
    if (e.pointerId === stick.id) stickMove(stick, e.clientX, e.clientY, STICK);
    else if (e.pointerId === view.id) {
      const speed = TOUCH.lookSpeed * Math.min(tg.aim ? TOUCH.aimLookScale : 1, lookScale);
      const r = look(camera.rotation.y, camera.rotation.x, e.clientX - view.x, e.clientY - view.y, speed, TOUCH.maxPitch);
      camera.rotation.set(r.pitch, r.yaw, 0, "YXZ");
      view.x = e.clientX;
      view.y = e.clientY;
    }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === stick.id) {
      stickEnd(stick);
      if (TOUCH.runStopsOnRelease) setRun(false);
    }
    if (e.pointerId === view.id) view.id = -1;
    if (e.pointerId === fireId) fireEnd();
  };
  const onHidden = () => {
    if (document.hidden) setEngaged(false);
  };
  const onBlur = () => dropFingers();

  dom.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onHidden);

  return {
    stick,
    setActive(on) {
      active = on;
      if (!on) setEngaged(false);
    },
    engaged: () => engaged,
    engage: () => {
      if (active) setEngaged(true);
    },
    release: () => setEngaged(false),
    setLookScale(k) {
      lookScale = k;
    },
    intent: (): MoveIntent => ({ forward: stick.y, strafe: stick.x, run: tg.run }),
    firePress(id, x, y) {
      if (!engaged) return;
      if (fireId === -1) {
        fireId = id;
        events.onTrigger(true);
      }
      startView(id, x, y); // dragging off the fire button turns the view
    },
    reload() {
      if (engaged) events.onReload();
    },
    interact() {
      if (engaged) events.onInteract();
    },
    toggleAim() {
      if (engaged) setAim(!tg.aim);
    },
    toggleRun() {
      if (engaged) setRun(!tg.run);
    },
    toggles: () => ({ ...tg }),
    dispose() {
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHidden);
    },
  };
}
