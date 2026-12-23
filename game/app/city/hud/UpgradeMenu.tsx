import { useEffect, useState } from "react";
import { UPGRADES } from "../config/progression";
import { WEAPON_LIMIT, WEAPONS, type WeaponId } from "../config/weapons";
import type { HudState } from "../game/hud-store";
import type { Upgrade } from "../game/upgrades";
import type { PlayerStats } from "../player/stats";
import type { Loadout } from "../weapons/loadout";

// The level-up menu: what the level gave, and one card to take. The game waits while it is open.

const pct = (v: number) => `${Math.round(v * 100)}%`;
const STAT_LINES: [string, (s: PlayerStats) => string][] = [
  ["Damage", (s) => s.damage.toFixed(0)],
  ["Shots / s", (s) => (1 / s.shotInterval).toFixed(1)],
  ["Reload", (s) => `${s.reloadTime.toFixed(2)} s`],
  ["Magazine", (s) => String(s.magSize)],
  ["Health", (s) => String(s.maxHp)],
  ["Resistance", (s) => pct(s.armor)],
  ["Speed", (s) => pct(s.moveScale)],
];

type Menu = NonNullable<HudState["upgrade"]>;

// Give it a new key for every choice, so it opens on the cards. With no free slot, a weapon card leads to a second
// screen: which one to drop, or back to the same cards.
export function UpgradeMenu({ menu, owned, onPick }: { menu: Menu; owned: Loadout; onPick: (u: Upgrade, slot?: number) => void }) {
  const [swapFor, setSwapFor] = useState<WeaponId | null>(null);
  const pick = (u: Upgrade) => {
    if (u.kind === "weapon" && owned.length >= WEAPON_LIMIT) setSwapFor(u.id);
    else onPick(u);
  };
  return (
    <div role="dialog" aria-label="Level up" className="absolute inset-0 z-30 flex overflow-y-auto bg-black/75 p-3 font-mono uppercase tracking-widest">
      <div className="m-auto flex flex-col items-center gap-3 text-center">
        {swapFor ? (
          <SwapScreen id={swapFor} owned={owned} onDrop={(slot) => onPick({ kind: "weapon", id: swapFor }, slot)} onBack={() => setSwapFor(null)} />
        ) : (
          <Cards menu={menu} onPick={pick} />
        )}
      </div>
    </div>
  );
}

// False for a moment after a screen opens: a click or tap meant for the game, or for the screen before, must not choose.
function useReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), UPGRADES.guard);
    return () => clearTimeout(t);
  }, []);
  return ready;
}

function Cards({ menu, onPick }: { menu: Menu; onPick: (u: Upgrade) => void }) {
  const ready = useReady();
  const lines = STAT_LINES.map(([label, show]) => [label, show(menu.from), show(menu.to)]).filter(([, a, b]) => a !== b);
  return (
    <>
      <div>
        <div className="text-2xl font-bold text-amber-300">Level up · {menu.level}</div>
        <div className="text-xs text-white/60">{menu.choices > 1 ? `Choose an upgrade · ${menu.choices} left` : "Choose an upgrade"}</div>
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-0.5 text-[11px] tracking-wide sm:grid-cols-4">
        {lines.map(([label, a, b]) => (
          <div key={label} className="flex justify-between gap-2 whitespace-nowrap">
            <span className="text-white/60">{label}</span>
            <span>
              {a} → <span className="text-cyan-300">{b}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="flex gap-4">
        {menu.offers.map((u) => (
          <button
            key={u.kind}
            type="button"
            disabled={!ready}
            onClick={() => onPick(u)}
            className={`flex h-40 w-40 flex-col items-center justify-between rounded-lg border-2 bg-black/70 p-3 uppercase transition-opacity duration-200 disabled:opacity-40 sm:w-48 ${
              u.kind === "weapon" ? "border-cyan-400/70 hover:bg-cyan-500/25" : "border-rose-400/70 hover:bg-rose-500/25"
            }`}
          >
            {u.kind === "weapon" ? <WeaponCard id={u.id} /> : <HealthCard from={menu.to.maxHp} to={menu.nextMaxHp} />}
          </button>
        ))}
      </div>
    </>
  );
}

function SwapScreen({ id, owned, onDrop, onBack }: { id: WeaponId; owned: Loadout; onDrop: (slot: number) => void; onBack: () => void }) {
  const ready = useReady();
  return (
    <>
      <div>
        <div className="text-xl font-bold text-amber-300">Drop a weapon?</div>
        <div className="text-xs text-white/60">
          It makes room for: <span className="font-bold text-cyan-300">{WEAPONS[id].name}</span>
        </div>
      </div>
      <div className="flex gap-3">
        {owned.map((w, slot) => (
          <button
            key={w}
            type="button"
            disabled={!ready}
            onClick={() => onDrop(slot)}
            className="flex h-32 w-[min(10rem,22vw)] flex-col items-center justify-between rounded-lg border-2 border-amber-400/60 bg-black/70 p-2 uppercase transition-opacity duration-200 hover:bg-amber-500/25 disabled:opacity-40"
          >
            <span className="text-[11px] text-white/60">Drop</span>
            <WeaponIcon id={w} />
            <span className="text-xs font-bold text-amber-200">{WEAPONS[w].name}</span>
          </button>
        ))}
      </div>
      <button type="button" disabled={!ready} onClick={onBack} className="rounded-md border border-cyan-400/60 bg-black/50 px-8 py-2.5 text-sm font-semibold uppercase text-cyan-300 hover:bg-cyan-400/20 disabled:opacity-40">
        ← Back
      </button>
    </>
  );
}

function WeaponIcon({ id }: { id: WeaponId }) {
  const { asset, dual } = WEAPONS[id];
  // eslint-disable-next-line @next/next/no-img-element -- a 1 KB SVG: nothing to optimise
  const icon = <img src={`${asset}.svg`} alt="" draggable={false} className="min-h-0 w-full flex-1 object-contain" />;
  return (
    <span className="flex h-16 w-24 flex-col gap-1">
      {icon}
      {dual && icon}
    </span>
  );
}

function WeaponCard({ id }: { id: WeaponId }) {
  return (
    <>
      <span className="text-[11px] text-white/60">New weapon</span>
      <WeaponIcon id={id} />
      <span className="text-sm font-bold text-cyan-300">{WEAPONS[id].name}</span>
    </>
  );
}

function HealthCard({ from, to }: { from: number; to: number }) {
  return (
    <>
      <span className="text-[11px] text-white/60">Max health</span>
      <span className="text-4xl font-bold text-rose-400">+{pct(UPGRADES.health)}</span>
      <span className="text-sm">
        {from} → <span className="font-bold text-rose-300">{to}</span>
      </span>
    </>
  );
}
