import type * as THREE from "three";
import { PLAYER, TOUCH } from "../config/player";
import { createDoubleTap } from "./double-tap";
import type { Input, InputEvents, MoveIntent } from "./input";
import { createStick, look, stickEnd, stickMove, stickStart, type Stick } from "./stick";

// Touch input for first person (phones, tablets). Same Input as the mouse one, plus the buttons the
// on-screen controls call. Pointer Events, several fingers at once, each tracked by pointerId:
// - a finger landing on the left part of the screen starts the move stick where it lands (stick.ts);
// - a finger landing anywhere else on the game surface turns the view while it drags;
// - the fire button holds the trigger until that finger lifts, and turns the view with it (firePress).
// - in a car (setDriving) the stick only steers, and the gas and reverse buttons drive while held (pedalPress).
// "Engaged" means playing: set by a tap on the game surface (or engage()), cleared by release(),
// by turning the input off, and when the page is hidden.

export type Toggles = { aim: boolean; run: boolean };

export type Pedal = "gas" | "reverse"; // reverse brakes first, like S on the keyboard
export type PedalsHeld = Record<Pedal, boolean>;

export type TouchEvents = InputEvents & {
  onStartTap: () => void; // the finger that started playing lifted: browsers allow fullscreen here, not on its way down
  onToggles: (t: Toggles) => void;
  onPedals: (p: PedalsHeld) => void;
};

export type TouchInput = Input & {
  stick: Readonly<Stick>; // for drawing: id is -1 while no finger holds it
  firePress: (pointerId: number, x: number, y: number) => void;
  setDriving: (on: boolean) => void; // call on getting into a car and out of it
  pedalPress: (pedal: Pedal, pointerId: number) => void;
  reload: () => void;
  interact: () => void;
  hack: () => void;
  jump: () => void;
  toggleAim: () => void; // twice, with an implant that uses it: he ends up aiming
  toggleRun: () => void; // twice: the dash, and running stays as it was
  crouch: () => void; // turns run off
  toggles: () => Toggles;
};

const STICK = { radius: TOUCH.stickRadius, deadzone: TOUCH.stickDeadzone, follow: TOUCH.stickFollow };

export function createTouchInput(camera: THREE.Camera, dom: HTMLElement, events: TouchEvents): TouchInput {
  let active = false;
  let engaged = false;
  let lookScale = 1;
  const stick = createStick();
  const view = { id: -1, x: 0, y: 0 }; // the finger turning the view
  let startId = -1; // the finger whose tap started playing, until it lifts
  let fireId = -1; // the finger holding the fire button
  let driving = false;
  const pedals: Record<Pedal, number> = { gas: -1, reverse: -1 }; // the finger holding each one
  const tg: Toggles = { aim: false, run: false };
  const runTwice = createDoubleTap(PLAYER.dash.tap);
  const aimTwice = createDoubleTap(PLAYER.eyes.tap);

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
  const setPedal = (pedal: Pedal, id: number) => {
    if (pedals[pedal] === id) return;
    pedals[pedal] = id;
    events.onPedals({ gas: pedals.gas !== -1, reverse: pedals.reverse !== -1 });
  };
  const pedalsEnd = () => {
    setPedal("gas", -1);
    setPedal("reverse", -1);
  };
  const dropFingers = () => {
    stickEnd(stick);
    view.id = -1;
    fireEnd();
    pedalsEnd();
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
      startId = e.pointerId;
      setEngaged(true); // the first tap only starts playing
      return;
    }
    if (e.clientX < window.innerWidth * TOUCH.stickZone) {
      if (stick.id === -1) stickStart(stick, e.pointerId, e.clientX, e.clientY);
    } else startView(e.pointerId, e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (!engaged) return;
    if (e.pointerId === stick.id) stickMove(stick, e.clientX, driving ? stick.baseY : e.clientY, STICK); // driving: sideways only
    else if (e.pointerId === view.id) {
      const speed = TOUCH.lookSpeed * Math.min(tg.aim ? TOUCH.aimLookScale : 1, lookScale);
      const r = look(camera.rotation.y, camera.rotation.x, e.clientX - view.x, e.clientY - view.y, speed, TOUCH.maxPitch);
      camera.rotation.set(r.pitch, r.yaw, 0, "YXZ");
      view.x = e.clientX;
      view.y = e.clientY;
    }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === startId) {
      startId = -1;
      if (engaged && e.type === "pointerup") events.onStartTap();
    }
    if (e.pointerId === stick.id) {
      stickEnd(stick);
      if (TOUCH.runStopsOnRelease) setRun(false);
    }
    if (e.pointerId === view.id) view.id = -1;
    if (e.pointerId === fireId) fireEnd();
    if (e.pointerId === pedals.gas) setPedal("gas", -1);
    if (e.pointerId === pedals.reverse) setPedal("reverse", -1);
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
    intent: (): MoveIntent => {
      if (!driving) return { forward: stick.y, strafe: stick.x, run: tg.run };
      return { forward: pedals.reverse !== -1 ? -1 : pedals.gas !== -1 ? 1 : 0, strafe: stick.x, run: false }; // both held: reverse wins
    },
    setDriving(on) {
      if (on === driving) return;
      driving = on;
      pedalsEnd();
      fireEnd();
      setAim(false);
      setRun(false);
      // a finger on the stick stays on it, from the centre: walking must not turn into steering, nor the other way
      if (stick.id !== -1) stickStart(stick, stick.id, stick.knobX, stick.knobY);
    },
    pedalPress(pedal, id) {
      if (engaged && driving && pedals[pedal] === -1) setPedal(pedal, id);
    },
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
    hack() {
      if (engaged) events.onHack();
    },
    jump() {
      if (engaged) events.onJump();
    },
    toggleAim() {
      if (!engaged) return;
      setAim((aimTwice(performance.now()) && events.onAimTwice()) || !tg.aim);
    },
    toggleRun() {
      if (!engaged) return;
      setRun(!tg.run);
      if (runTwice(performance.now())) events.onDash();
    },
    crouch() {
      if (!engaged) return;
      setRun(false);
      events.onCrouch();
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
