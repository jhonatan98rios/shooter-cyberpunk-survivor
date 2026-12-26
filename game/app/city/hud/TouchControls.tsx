import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import { TOUCH } from "../config/player";
import type { CarHud } from "../game/hud-store";
import type { HookHud } from "../player/hook";
import type { Stick } from "../player/stick";
import type { PedalsHeld, Toggles, TouchInput } from "../player/touch";

// On-screen controls for touch play: the floating move stick (drawn where the finger landed) and the
// fire / reload / aim / run / crouch (and hack, jump) buttons at the bottom right, and a pause button at the top left (there is
// no Esc on a phone). In a car, gas and reverse take the place of the weapon buttons. The stick is moved by drawStick every frame
// through refs, without React renders.

const R = TOUCH.stickRadius;
const KNOB = Math.round(R * 0.9); // knob diameter

// Where the stick rests when no finger holds it: a faded hint of where to put the thumb.
const restPos = () => ({ x: Math.max(R + 24, window.innerWidth * 0.14), y: window.innerHeight * 0.68 });

export function drawStick(stick: Readonly<Stick> | null, base: HTMLDivElement | null, knob: HTMLDivElement | null) {
  if (!stick || !base || !knob) return;
  const held = stick.id !== -1;
  const rest = restPos();
  const bx = held ? stick.baseX : rest.x;
  const by = held ? stick.baseY : rest.y;
  base.style.transform = `translate(${bx - R}px, ${by - R}px)`;
  base.style.opacity = held ? "0.9" : "0.3";
  knob.style.transform = `translate(${(held ? stick.knobX : bx) - KNOB / 2}px, ${(held ? stick.knobY : by) - KNOB / 2}px)`;
  knob.style.opacity = held ? "1" : "0.35";
}

type Props = {
  input: () => TouchInput | null | undefined; // read when a button is pressed
  toggles: Toggles;
  crouched: boolean;
  pedals: PedalsHeld;
  car: CarHud | null;
  hack: boolean; // he has one
  jump: boolean; // he has the super jump
  hook: HookHud | null; // in the air it takes the place of the jump
  canHack: boolean; // something is under the crosshair
  baseRef: RefObject<HTMLDivElement | null>;
  knobRef: RefObject<HTMLDivElement | null>;
};

export function TouchControls({ input, toggles, crouched, pedals, car, hack, jump, hook, canHack, baseRef, knobRef }: Props) {
  // Button corners from the bottom right, safe areas included (notch, home bar).
  const at = (right: number, bottom: number, size: number): CSSProperties => ({
    width: size,
    height: size,
    right: `calc(env(safe-area-inset-right) + ${right}px)`,
    bottom: `calc(env(safe-area-inset-bottom) + ${bottom}px)`,
  });
  const F = TOUCH.fireButton;
  const B = TOUCH.button;
  return (
    <>
      <div ref={baseRef} className="pointer-events-none absolute left-0 top-0 z-10 rounded-full border-2 border-cyan-300/60 bg-black/25" style={{ width: R * 2, height: R * 2, opacity: 0 }} />
      <div ref={knobRef} className="pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-cyan-300/70 shadow-[0_0_16px_rgba(103,232,249,0.6)]" style={{ width: KNOB, height: KNOB, opacity: 0 }} />
      <Pad
        style={{ width: 44, height: 44, left: "calc(env(safe-area-inset-left) + 12px)", top: "calc(env(safe-area-inset-top) + 12px)" }}
        onDown={() => input()?.release()}
        className="rounded-md text-base"
      >
        ❚❚
      </Pad>
      {/* left of Reload, over the weapon bar */}
      {(car?.driving || car?.canEnter) && (
        <Pad style={at(28 + F + 4 + B + 18, 36 + F - 4, B)} onDown={() => input()?.interact()} className="border-amber-300/80 bg-amber-500/40">
          {car.driving ? "Exit" : "Steal"}
        </Pad>
      )}
      {/* over Steal */}
      {hack && !car?.driving && (
        <Pad style={at(28 + F + 4 + B + 18, 36 + F - 4 + B + 14, B)} onDown={() => input()?.hack()} on={canHack} className={canHack ? "" : "opacity-60"}>
          Hack
        </Pad>
      )}
      {car?.driving ? <DrivePads input={input} pedals={pedals} at={at} /> : <WeaponPads input={input} toggles={toggles} crouched={crouched} jump={jump} hook={hook} at={at} />}
    </>
  );
}

type At = { at: (right: number, bottom: number, size: number) => CSSProperties };

// Held, not tapped. The stick only steers while these are shown.
function DrivePads({ input, pedals, at }: Pick<Props, "input" | "pedals"> & At) {
  const G = TOUCH.gasButton;
  return (
    <>
      <Pad style={at(28, 36, G)} onDown={(e) => input()?.pedalPress("gas", e.pointerId)} on={pedals.gas} className="text-sm">
        Gas
      </Pad>
      <Pad style={at(28 + G + 18, 30, TOUCH.reverseButton)} onDown={(e) => input()?.pedalPress("reverse", e.pointerId)} on={pedals.reverse}>
        Reverse
      </Pad>
    </>
  );
}

function WeaponPads({ input, toggles, crouched, jump, hook, at }: Pick<Props, "input" | "toggles" | "crouched" | "jump" | "hook"> & At) {
  const F = TOUCH.fireButton;
  const B = TOUCH.button;
  return (
    <>
      <Pad style={at(28, 36, F)} onDown={(e) => input()?.firePress(e.pointerId, e.clientX, e.clientY)} className="border-rose-400/80 bg-rose-600/40 text-sm">
        Fire
      </Pad>
      <Pad style={at(28 + F + 18, 30, B)} onDown={() => input()?.toggleRun()} on={toggles.run}>
        Run
      </Pad>
      <Pad style={at(28 + (F - B) / 2, 36 + F + 18, B)} onDown={() => input()?.toggleAim()} on={toggles.aim}>
        Aim
      </Pad>
      <Pad style={at(28 + F + 4, 36 + F - 4, B)} onDown={() => input()?.reload()}>
        Reload
      </Pad>
      <Pad style={at(28 + F + 4, 36 + F - 4 + B + 14, B)} onDown={() => input()?.crouch()} on={crouched}>
        Crouch
      </Pad>
      {/* over Aim */}
      {jump && (
        <Pad style={at(28 + (F - B) / 2, 36 + F + 18 + B + 12, B)} onDown={() => input()?.jump()} on={!!hook?.aimed}>
          {hook?.air ? "Grab" : "Jump"}
        </Pad>
      )}
    </>
  );
}

// No backdrop blur here: over a moving picture the phone blurs it again every frame.
function Pad(props: { style: CSSProperties; onDown: (e: ReactPointerEvent) => void; on?: boolean; className?: string; children: ReactNode }) {
  const { style, onDown, on, className = "", children } = props;
  return (
    <button
      type="button"
      style={style}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation(); // a button press is not a look or stick touch
        onDown(e);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`absolute z-20 flex touch-none select-none items-center justify-center border-2 ${className.includes("rounded-") ? "" : "rounded-full"} font-mono text-[11px] font-bold uppercase tracking-wider text-white active:scale-95 ${
        on ? "border-cyan-200 bg-cyan-500/60 shadow-[0_0_18px_rgba(103,232,249,0.7)]" : "border-white/40 bg-black/35"
      } ${className}`}
    >
      {children}
    </button>
  );
}

// Touch play is landscape only. Shown while the screen is upright; a tap asks for fullscreen and the
// landscape lock (Android), on iOS the player turns the phone.
export function RotateOverlay({ onTap }: { onTap: () => void }) {
  return (
    <div
      onClick={onTap} // not pointerdown: browsers refuse fullscreen while the finger goes down
      className="absolute inset-0 z-40 flex touch-none select-none flex-col items-center justify-center gap-3 bg-black/90 px-8 text-center uppercase tracking-widest text-cyan-200"
    >
      <div className="text-5xl">⟳</div>
      <div>Rotate your device</div>
      <div className="text-xs normal-case tracking-normal text-white/60">The game plays in landscape</div>
    </div>
  );
}
