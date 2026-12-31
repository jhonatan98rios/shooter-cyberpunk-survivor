"use client";

import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ITEMS, SHOP_TAB_IDS, SHOP_TABS, UPGRADES, type ItemId, type ShopItem, type ShopTab, type UpgradeId } from "../config/economy";
import { RAM_OF } from "../config/hacks";
import { dollars } from "../game/earnings";
import { EMPTY_PROFILE, isHack, onTab, profile, valueAt, type Picked, type Profile } from "../game/profile";

// The shop: a button that opens the panel. Used by the main menu and by the death screen, never during a run.

export const useProfile = () => useSyncExternalStore(profile.subscribe, profile.get, () => EMPTY_PROFILE);

export function ShopButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Shop
      </button>
      {/* in the body: the death screen is under the buttons of the page */}
      {open && createPortal(<ShopPanel onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function ShopPanel({ onClose }: { onClose: () => void }) {
  const p = useProfile();
  const [tab, setTab] = useState<ShopTab>("hacks");
  const { items, upgrades } = onTab(p.owned, tab);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shop"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-black/80 p-2 text-white sm:flex-row sm:gap-3"
    >
      {/* outside the panel, at its top right corner; over it where the screen has no room beside it */}
      <div className="flex w-full max-w-md justify-end sm:order-last sm:h-full sm:max-h-[36rem] sm:w-auto sm:items-start">
        <button type="button" onClick={onClose} aria-label="Close" className="flex size-11 items-center justify-center rounded-md border border-white/40 bg-black/60 text-xl leading-none hover:bg-white/10">
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      {/* as wide as the button: keeps the panel in the middle */}
      <div className="hidden w-11 shrink-0 sm:order-first sm:block" />
      <div className="flex max-h-[36rem] min-h-0 w-full max-w-md flex-1 flex-col rounded-lg sm:h-full border border-cyan-400/60 bg-[#0b0a1a] p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-bold tracking-widest text-cyan-300 uppercase">Shop</h2>
          <span className="font-mono text-lg font-bold text-emerald-300" aria-label="Balance">
            {dollars(p.money)}
          </span>
        </div>
        <Tabs tab={tab} onTab={setTab} />
        {/* key: each tab starts at its top */}
        <div key={tab} role="tabpanel" id="shop-panel" aria-labelledby={`shop-tab-${tab}`} tabIndex={0} className="min-h-0 flex-1 touch-pan-y overflow-y-auto">
          <ul className="flex flex-col gap-2">
            {items.map((id) => (
              <Item key={id} id={id} profile={p} />
            ))}
            {upgrades.map((id) => (
              <UpgradeCard key={id} id={id} profile={p} />
            ))}
          </ul>
          {tab === "passive" && !upgrades.includes("ram") && <p className="mt-3 text-sm text-white/70">RAM upgrades are sold here once you own a hack.</p>}
        </div>
      </div>
    </div>
  );
}

function Tabs({ tab, onTab }: { tab: ShopTab; onTab: (t: ShopTab) => void }) {
  // the arrows move between tabs, as Tab only reaches the open one
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = SHOP_TAB_IDS[(SHOP_TAB_IDS.indexOf(tab) + step + SHOP_TAB_IDS.length) % SHOP_TAB_IDS.length];
    onTab(next);
    document.getElementById(`shop-tab-${next}`)?.focus();
  };
  return (
    <div role="tablist" aria-label="Sections of the shop" onKeyDown={onKey} className="mb-3 grid grid-cols-3 border-b border-white/20">
      {SHOP_TAB_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`shop-tab-${id}`}
          aria-selected={id === tab}
          aria-controls="shop-panel"
          tabIndex={id === tab ? 0 : -1}
          onClick={() => onTab(id)}
          className={`-mb-px border-b-2 px-1 py-2 text-xs font-semibold tracking-wide uppercase ${id === tab ? "border-cyan-300 text-cyan-200" : "border-transparent text-white/60 hover:text-white"}`}
        >
          {SHOP_TABS[id]}
        </button>
      ))}
    </div>
  );
}

// What he can load side by side with this much RAM, or how long each hack takes to load.
function effect(id: "ram" | "speed", value: number, { car, drone }: Picked) {
  const along = [car, drone].filter((h) => h !== null);
  return along.map((o) => (id === "ram" ? `${Math.floor(value / RAM_OF[o])} × ${ITEMS[o].name}` : `${ITEMS[o].name} ${(RAM_OF[o] / value).toFixed(1)} s`)).join(id === "ram" ? " or " : ", ");
}

const EYES_DO = ["nothing", "enemies stand out while you aim", "aim twice: straight to the body", "aim twice: straight to the head, or the tail rotor"]; // by value

function UpgradeCard({ id, profile: { money, picked, levels } }: { id: UpgradeId; profile: Profile }) {
  const { name, description, levels: all } = UPGRADES[id];
  const level = levels[id];
  const next = all[level] as (typeof all)[number] | undefined; // none after the last one
  const missing = next ? next.price - money : 0;
  const line = (l: number) => {
    const v = valueAt(id, l);
    if (id === "armor") return `${Math.round(v * 100)}% less damage`;
    if (id === "bite") return `x${v} damage`;
    if (id === "heart") return `x${v} health`;
    if (id === "hands") return `${Math.round((v - 1) * 100)}% faster`;
    if (id === "eyes") return EYES_DO[v];
    return `${id === "ram" ? `${v} RAM` : `x${v}`}: ${effect(id, v, picked)}`;
  };
  return (
    <li className={`rounded-md border p-3 ${next ? "border-white/25" : "border-emerald-400/50"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold tracking-wide uppercase">
          {name} <span className="text-sm text-white/60">{level}/{all.length}</span>
        </h3>
        {next && <span className="font-mono text-emerald-300">{dollars(next.price)}</span>}
      </div>
      <p className="mt-1 text-sm text-white/70">{description}</p>
      <p className="mt-1 text-sm text-white/70">Now {line(level)}</p>
      {next && <p className="text-sm text-cyan-200">Next {line(level + 1)}</p>}
      <BuyButton missing={missing} done={next ? null : "Max level"} onBuy={() => profile.upgrade(id)} />
    </li>
  );
}

// done: what it says when there is nothing left to buy
function BuyButton({ missing, done, onBuy }: { missing: number; done: string | null; onBuy: () => void }) {
  return (
    <button
      type="button"
      disabled={!!done || missing > 0}
      onClick={onBuy}
      className="mt-3 w-full rounded-md bg-cyan-700 px-4 py-2 text-sm font-semibold tracking-wide uppercase hover:bg-cyan-600 disabled:bg-white/10 disabled:text-white/60"
    >
      {done ?? (missing > 0 ? `${dollars(missing)} short` : "Buy")}
    </button>
  );
}

function Item({ id, profile: { money, owned, levels, picked } }: { id: ItemId; profile: Profile }) {
  const { name, description, price, needs }: ShopItem = ITEMS[id];
  const has = owned.includes(id);
  const along = picked.car === id || picked.drone === id;
  const ram = isHack(id) ? RAM_OF[id] : null;
  const short = ram === null ? 0 : ram - valueAt("ram", levels.ram); // RAM missing to take it along
  return (
    <li className={`rounded-md border p-3 ${along || (has && ram === null) ? "border-emerald-400/70" : "border-white/25"} ${needs ? "ml-4" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold tracking-wide uppercase">
          {name} {ram !== null && <span className="text-sm text-cyan-300">{ram} RAM</span>}
        </h3>
        <span className="font-mono text-emerald-300">{has ? "Owned" : dollars(price)}</span>
      </div>
      <p className="mt-1 text-sm text-white/70">{description}</p>
      {!has && short > 0 && <p className="mt-1 text-sm text-amber-300">Needs {short} more RAM to be used</p>}
      {has && ram === null ? null : has ? (
        <button
          type="button"
          disabled={along || short > 0}
          aria-pressed={along}
          onClick={() => profile.pick(id)}
          className="mt-3 w-full rounded-md border border-cyan-400/60 px-4 py-2 text-sm font-semibold tracking-wide uppercase hover:bg-cyan-400/10 disabled:border-white/20 disabled:text-white/60"
        >
          {along ? "In use" : short > 0 ? `Needs ${short} more RAM` : "Use this one"}
        </button>
      ) : (
        <BuyButton missing={price - money} done={null} onBuy={() => profile.buy(id)} />
      )}
    </li>
  );
}
