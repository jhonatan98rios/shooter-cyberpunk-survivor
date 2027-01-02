import type { ReactNode, RefObject } from "react";
import { HUD } from "../config/player";
import { RENDER } from "../config/render";
import { STARS } from "../config/threat";
import { WEAPONS } from "../config/weapons";
import type { Threat } from "../game/director";
import { dollars } from "../game/earnings";
import type { BuildingHud } from "../buildings/buildings";
import type { BossHud, CarHud } from "../game/hud-store";
import type { Progress } from "../game/progression";
import type { AmmoState } from "../weapons/weapon";
import { ShopButton } from "./ShopMenu";

// In-game HUD pieces (first person). They only draw what the game put in the HUD store.

// The circle is where bullets of a weapon with a wide spread land.
export function Crosshair({ ammo }: { ammo: AmmoState }) {
  const { spread, dual } = WEAPONS[ammo.weapon];
  const size = (Math.tan(spread.hip) / Math.tan((RENDER.camera.fovFps * Math.PI) / 360)) * 100; // % of the screen height
  return (
    <>
      {spread.hip >= 0.02 && !ammo.aiming && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40" style={{ width: `${size}dvh`, height: `${size}dvh` }} />
      )}
      <div className={`pointer-events-none absolute left-1/2 top-1/2 z-10 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 ${ammo.aiming && !dual ? "opacity-0" : ""}`} />
    </>
  );
}

// The picture through a scope: a black mask with a round hole, and a cross.
export function ScopeOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10" style={{ background: "radial-gradient(circle at center, transparent 42dvh, #000 42.4dvh)" }}>
      <div className="absolute left-1/2 top-1/2 h-[84dvh] w-px -translate-x-1/2 -translate-y-1/2 bg-black/80" />
      <div className="absolute left-1/2 top-1/2 h-px w-[84dvh] -translate-x-1/2 -translate-y-1/2 bg-black/80" />
      <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500" />
    </div>
  );
}

// A "✕" on the crosshair when a bullet lands on a creature. The game fades it by writing the style.
export function HitMarker({ markerRef }: { markerRef: RefObject<HTMLDivElement | null> }) {
  return <div ref={markerRef} className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-2xl font-bold opacity-0">✕</div>;
}

// Red edge flash when the player is hit. The game fades it by writing the style.
export function HurtFlash({ flashRef }: { flashRef: RefObject<HTMLDivElement | null> }) {
  // Two gradients on a layer of its own: a blurred shadow this big is painted again every frame it fades, over the whole screen.
  const red = "rgba(255,0,40,0.6)";
  const edges = ["to right", "to bottom"].map((way) => `linear-gradient(${way}, ${red}, transparent 16%, transparent 84%, ${red})`).join(", ");
  return <div ref={flashRef} className="pointer-events-none absolute inset-0 z-10 opacity-0 will-change-[opacity]" style={{ background: edges }} />;
}

// Touch play: the stars and under them the ammo, at the top right, clear of the middle of the screen and of the
// buttons. low: leaves the top line free for the fps monitor.
export function TouchCorner({ low, children }: { low: boolean; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute z-10 flex flex-col items-end gap-1.5"
      style={{ right: "calc(env(safe-area-inset-right) + 12px)", top: `calc(env(safe-area-inset-top) + ${low ? 40 : 12}px)` }}
    >
      {children}
    </div>
  );
}

// touch: small, placed by TouchCorner, left of the Jump button (TOUCH_PADS).
export function AmmoCounter({ ammo, touch = false }: { ammo: AmmoState; touch?: boolean }) {
  return (
    <div className={`pointer-events-none text-right font-mono uppercase tracking-widest ${touch ? "mr-[6.5rem] leading-none [text-shadow:0_0_6px_#000]" : "absolute bottom-6 right-6 z-10"}`}>
      <div className={`${touch ? "text-lg leading-none" : "text-4xl"} font-bold ${ammo.mag === 0 ? "text-rose-400" : "text-cyan-300"}`}>
        {ammo.mag}
        <span className={`${touch ? "text-xs" : "text-xl"} text-white/60`}> / ∞</span>
      </div>
      <div className={`text-amber-300 ${touch ? "mt-0.5 text-[10px]" : "h-5 text-xs"}`}>{ammo.reloading ? "Reloading…" : ammo.mag === 0 ? "Out of ammo · R" : ""}</div>
    </div>
  );
}

export function HealthBar({ hp, maxHp }: { hp: number; maxHp: number }) {
  const low = hp <= maxHp * HUD.lowHp;
  return (
    <div className="pointer-events-none absolute bottom-8 left-1/2 z-10 w-56 -translate-x-1/2 font-mono uppercase tracking-widest">
      <div className="mb-1 flex justify-between text-xs text-white/70">
        <span>Health</span>
        <span className={low ? "text-rose-400" : "text-cyan-300"}>{Math.ceil(hp)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-black/60">
        <div className={`h-full transition-[width] duration-200 ${low ? "bg-rose-500" : "bg-cyan-400"}`} style={{ width: `${(hp / maxHp) * 100}%` }} />
      </div>
    </div>
  );
}

// Over the player's bars: the car he drives, has just shot, or could get into.
export function CarBar({ car }: { car: CarHud }) {
  const low = car.hp <= car.maxHp * HUD.lowHp;
  return (
    <div className={`pointer-events-none absolute left-1/2 z-10 w-64 -translate-x-1/2 font-mono uppercase tracking-widest [text-shadow:0_0_6px_#000] ${car.driving ? "bottom-[4.5rem]" : "bottom-36"}`}>
      {car.driving && (
        <div className="mb-1 text-center text-3xl font-bold leading-none text-amber-300">
          {car.kmh}
          <span className="text-xs text-white/70"> km/h</span>
        </div>
      )}
      {(car.canEnter || car.driving) && <div className="mb-1 text-center text-xs text-amber-300">F · {car.driving ? (car.bike ? "Get off" : "Get out") : car.bike ? "Steal motorcycle" : "Steal car"}</div>}
      <div className="mb-1 flex justify-between text-xs text-white/70">
        <span>{car.bike ? "Motorcycle" : "Car"}</span>
        <span className={low ? "text-rose-400" : "text-amber-300"}>{car.hp > 0 ? car.hp : "Wrecked"}</span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-black/60">
        <div className={`h-full transition-[width] duration-200 ${low ? "bg-rose-500" : "bg-amber-400"}`} style={{ width: `${(car.hp / car.maxHp) * 100}%` }} />
      </div>
    </div>
  );
}

// The building he has just hit. raised: above the bar of a car.
export function BuildingBar({ building, raised, touch }: { building: BuildingHud; raised: boolean; touch: boolean }) {
  const share = building.hp / building.maxHp;
  return (
    <div className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 font-mono uppercase tracking-widest text-white/70 [text-shadow:0_0_6px_#000] ${touch ? "bottom-24 w-44 text-[10px]" : `w-64 text-xs ${raised ? "bottom-52" : "bottom-36"}`}`}>
      <div className="mb-1 flex justify-between">
        <span>{building.name}</span>
        <span className="text-orange-300">{building.hp > 0 ? building.hp : "Collapsing"}</span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-black/60">
        <div className="h-full bg-orange-400 transition-[width] duration-200" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// Threat stars, horde, time, kills and money, at the top centre. low: leaves the top line free for the fps monitor.
// touch: small, placed by TouchCorner.
export function ThreatBar({ threat, kills, money, low = false, touch = false }: { threat: Threat; kills: number; money: number; low?: boolean; touch?: boolean }) {
  return (
    <div className={`pointer-events-none font-mono uppercase [text-shadow:0_0_6px_#000] ${touch ? "text-right" : `absolute left-1/2 z-10 -translate-x-1/2 text-center tracking-widest ${low ? "top-10" : "top-3"}`}`}>
      <div className={`whitespace-nowrap leading-none ${touch ? "text-xl" : "text-2xl"}`} aria-label={`${threat.stars} of ${STARS.length} stars`}>
        {STARS.map((_, i) => (
          <span key={i} className={i < threat.stars ? "text-amber-300" : "text-white/25"}>
            ★
          </span>
        ))}
      </div>
      <div className={`mt-1 whitespace-nowrap text-white/80 ${touch ? "text-[10px] leading-none" : "text-[11px]"}`}>
        Horde {threat.horde} · {clock(threat.time)} · {kills} kills · <span className="text-emerald-300">{dollars(money)}</span>
      </div>
    </div>
  );
}

// A big enemy, at the top centre: under the stars, or at the very top on touch. low: leaves the top line free for the
// fps monitor.
export function BossBar({ boss, low = false, touch = false }: { boss: BossHud; low?: boolean; touch?: boolean }) {
  return (
    <div
      className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 text-center font-mono uppercase tracking-widest text-rose-400 [text-shadow:0_0_6px_#000] ${touch ? "w-44 text-[10px]" : "w-96 max-w-[60vw] text-xs"}`}
      style={{ top: `calc(env(safe-area-inset-top) + ${(touch ? 12 : 68) + (low ? 28 : 0)}px)` }}
    >
      <div className={`mb-1 whitespace-nowrap ${boss.incoming ? "animate-pulse" : ""}`}>
        {boss.name}
        {boss.incoming && " incoming"}
      </div>
      <div className={`overflow-hidden rounded bg-black/60 ${touch ? "h-1.5" : "h-2"}`}>
        <div className="h-full bg-rose-500 transition-[width] duration-200" style={{ width: `${(boss.hp / boss.maxHp) * 100}%` }} />
      </div>
    </div>
  );
}

// Under the health bar.
export function XpBar({ progress: { level, xp, xpNext } }: { progress: Progress }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex w-56 -translate-x-1/2 items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-amber-300">
      <span className="whitespace-nowrap">Lv {level}</span>
      <div className="h-1 flex-1 overflow-hidden rounded bg-black/60">
        <div className="h-full bg-amber-300 transition-[width] duration-200" style={{ width: `${xpNext ? (xp / xpNext) * 100 : 100}%` }} />
      </div>
      {!xpNext && <span>Max</span>}
    </div>
  );
}

// Touch play: health, XP and car in small rows beside the pause button (TouchControls.tsx), clear of the
// middle of the screen and of the thumbs. Replaces HealthBar, XpBar and CarBar there.
export function TouchStatus({ hp, maxHp, progress: { level, xp, xpNext }, car }: { hp: number; maxHp: number; progress: Progress; car: CarHud | null }) {
  const low = hp <= maxHp * HUD.lowHp;
  const carLow = !!car && car.hp <= car.maxHp * HUD.lowHp;
  return (
    <div
      className="pointer-events-none absolute z-10 grid w-[7.5rem] grid-cols-[auto_1fr_auto] items-center rounded bg-black/50 p-1.5 gap-x-1.5 gap-y-1 font-mono text-[10px] uppercase leading-none text-white/80 [text-shadow:0_0_4px_#000]"
      style={{ left: "calc(env(safe-area-inset-left) + 62px)", top: "calc(env(safe-area-inset-top) + 12px)" }}
    >
      <StatusRow label="HP" value={Math.ceil(hp)} share={hp / maxHp} text={low ? "text-rose-400" : "text-cyan-300"} bar={low ? "bg-rose-500" : "bg-cyan-400"} />
      <StatusRow label="XP" value={`Lv ${level}`} share={xpNext ? xp / xpNext : 1} text="text-amber-300" bar="bg-amber-300" />
      {car && <StatusRow label="Car" value={Math.max(0, car.hp)} share={car.hp / car.maxHp} text={carLow ? "text-rose-400" : "text-amber-300"} bar={carLow ? "bg-rose-500" : "bg-amber-400"} />}
      {car?.driving && (
        <div className="col-span-3 text-base font-bold leading-none text-amber-300">
          {car.kmh}
          <span className="text-[10px] text-white/70"> km/h</span>
        </div>
      )}
    </div>
  );
}

function StatusRow({ label, value, share, text, bar }: { label: string; value: string | number; share: number; text: string; bar: string }) {
  return (
    <>
      <span>{label}</span>
      <div className="h-1.5 overflow-hidden rounded bg-black/60">
        <div className={`h-full transition-[width] duration-200 ${bar}`} style={{ width: `${share * 100}%` }} />
      </div>
      <span className={`text-right ${text}`}>{value}</span>
    </>
  );
}

// money: made in this run. balance: all he has, this run included.
export function DeathScreen({ threat, level, kills, money, balance, onRestart }: { threat: Threat; level: number; kills: number; money: number; balance: number; onRestart: () => void }) {
  const lines: [string, string][] = [
    ["Survived", clock(threat.time)],
    ...(threat.lastStarTime > 0 ? [[`At ${STARS.length} stars`, clock(threat.lastStarTime)] as [string, string]] : []),
    ["Horde", String(threat.horde)],
    ["Kills", String(kills)],
    ["Level", String(level)],
    ["Earned", dollars(money)],
    ["Balance", dollars(balance)],
  ];
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/70 text-center uppercase tracking-widest">
      <div className="text-3xl font-bold text-rose-400">You died</div>
      <div className="text-2xl leading-none text-amber-300">
        {"★".repeat(threat.stars)}
        <span className="text-white/25">{"★".repeat(STARS.length - threat.stars)}</span>
      </div>
      <div className="grid gap-1 font-mono text-sm">
        {lines.map(([label, value]) => (
          <div key={label} className="flex w-56 justify-between">
            <span className="text-white/60">{label}</span>
            <span className="text-cyan-300">{value}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-3 text-sm">
        <button onClick={onRestart} className="rounded-md bg-cyan-700/80 px-5 py-2 text-white hover:bg-cyan-600">
          Restart
        </button>
        <ShopButton className="rounded-md border border-cyan-400/60 px-5 py-2 text-cyan-300 hover:bg-cyan-400/20" />
      </div>
    </div>
  );
}

export function StartOverlay({ touch = false, hack = false, jump = false, dash = false, hook = false, eyes = false }: { touch?: boolean; hack?: boolean; jump?: boolean; dash?: boolean; hook?: boolean; eyes?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/40 text-center text-cyan-200 uppercase tracking-widest">
      <div>{touch ? "Tap to play" : "Click to play"}</div>
      <div className="text-xs normal-case tracking-normal text-white/70">
        {touch
          ? `Left side: move · right side: drag to look · Fire, Aim, Run, Reload, Crouch, ${jump ? "Jump, " : ""}${hack ? "Hack, " : ""}Steal car buttons · ${dash ? "Run twice: dash · " : ""}${hook ? "Jump in the air: grab · " : ""}${eyes ? "Aim twice: turn to an enemy · " : ""}tap a weapon to change · ❚❚ pause`
          : `WASD move · Shift run${dash ? ", twice dash" : ""} · C crouch · mouse look · hold click to shoot · right click aim${eyes ? ", twice turn to an enemy" : ""} · R reload · F steal car · ${hack ? "E hack · " : ""}Space ${jump ? "jump, " : ""}${hook ? "again in the air grab, " : ""}handbrake · 1-4 or wheel weapon · Esc pause`}
      </div>
    </div>
  );
}
