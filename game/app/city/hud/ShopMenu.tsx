"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ITEM_IDS, ITEMS, UPGRADE_IDS, UPGRADES, type ItemId, type ShopItem, type UpgradeId } from "../config/economy";
import { RAM_OF } from "../config/hacks";
import { dollars } from "../game/earnings";
import { EMPTY_PROFILE, profile, valueAt, type Profile } from "../game/profile";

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
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 text-white">
      <div role="dialog" aria-modal="true" aria-label="Shop" className="max-h-full w-full max-w-md touch-pan-y overflow-y-auto rounded-lg border border-cyan-400/60 bg-[#0b0a1a] p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-bold tracking-widest text-cyan-300 uppercase">Shop</h2>
          <span className="font-mono text-lg font-bold text-emerald-300" aria-label="Balance">
            {dollars(p.money)}
          </span>
        </div>
        <ul className="flex flex-col gap-2">
          {ITEM_IDS.map((id) => (
            <Item key={id} id={id} profile={p} />
          ))}
          {p.owned.length > 0 && UPGRADE_IDS.map((id) => <UpgradeCard key={id} id={id} profile={p} />)}
        </ul>
        <div className="mt-4 flex justify-end text-sm font-semibold tracking-wide uppercase">
          <button type="button" onClick={onClose} className="rounded-md border border-white/30 px-4 py-2 hover:bg-white/10">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// What he can load side by side with this much RAM, or how long each hack takes to load.
function effect(id: UpgradeId, value: number, owned: readonly ItemId[]) {
  return owned.map((o) => (id === "ram" ? `${Math.floor(value / RAM_OF[o])} × ${ITEMS[o].name}` : `${ITEMS[o].name} ${(RAM_OF[o] / value).toFixed(1)} s`)).join(id === "ram" ? " or " : ", ");
}

function UpgradeCard({ id, profile: { money, owned, levels } }: { id: UpgradeId; profile: Profile }) {
  const { name, description, levels: all } = UPGRADES[id];
  const level = levels[id];
  const next = all[level] as (typeof all)[number] | undefined; // none after the last one
  const missing = next ? next.price - money : 0;
  const line = (l: number) => {
    const v = valueAt(id, l);
    return `${id === "ram" ? `${v} RAM` : `x${v}`}: ${effect(id, v, owned)}`;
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

function Item({ id, profile: { money, owned } }: { id: ItemId; profile: Profile }) {
  const { name, description, price }: ShopItem = ITEMS[id];
  const has = owned.includes(id);
  return (
    <li className={`rounded-md border p-3 ${has ? "border-emerald-400/50" : "border-white/25"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold tracking-wide uppercase">{name}</h3>
        <span className="font-mono text-emerald-300">{dollars(price)}</span>
      </div>
      <p className="mt-1 text-sm text-white/70">{description}</p>
      <BuyButton missing={price - money} done={has ? "Owned" : null} onBuy={() => profile.buy(id)} />
    </li>
  );
}
