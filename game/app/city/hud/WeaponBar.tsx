import { TOUCH, TOUCH_PADS } from "../config/player";
import { WEAPON_LIMIT, WEAPONS, type WeaponId } from "../config/weapons";
import type { Loadout } from "../weapons/loadout";

// The weapon selector: one box per slot, the free ones empty. At the bottom centre over the health bar. Number keys and the mouse wheel do the same.
// On touch it is small, at the very bottom and beside the Run button: a thumb that lands to move must not
// change the weapon.
const TOUCH_PLACE = {
  right: `calc(env(safe-area-inset-right) + ${TOUCH_PADS.run[0] + TOUCH.button / 2 + 12}px)`, // left of Run (TouchControls.tsx)
  bottom: "calc(env(safe-area-inset-bottom) + 6px)",
};

export function WeaponBar({ current, owned, touch, onSelect }: { current: WeaponId; owned: Loadout; touch: boolean; onSelect: (id: WeaponId) => void }) {
  const width = touch ? 26 : "clamp(28px, 6vw, 60px)";
  const height = touch ? "h-7" : "h-9";
  return (
    <div className={`absolute z-20 text-center font-mono uppercase tracking-widest ${touch ? "" : "bottom-[4.5rem] left-1/2 -translate-x-1/2"}`} style={touch ? TOUCH_PLACE : undefined}>
      <div className={`pointer-events-none text-cyan-300 [text-shadow:0_0_6px_#000] ${touch ? "mb-0.5 text-[10px] leading-none" : "mb-1 text-xs"}`}>{WEAPONS[current].name}</div>
      <div className="flex gap-1">
        {Array.from({ length: WEAPON_LIMIT }, (_, i) => {
          const id = owned[i];
          if (!id) return <div key={i} style={{ width }} className={`rounded border border-dashed border-white/15 bg-black/30 ${height}`} />;
          const { name, asset, dual } = WEAPONS[id];
          // eslint-disable-next-line @next/next/no-img-element -- a 1 KB SVG: nothing to optimise
          const icon = <img src={`${asset}.svg`} alt="" draggable={false} className="min-h-0 w-full flex-1 object-contain" />;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              aria-label={name}
              aria-pressed={id === current}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation(); // not a look or stick touch
                onSelect(id);
              }}
              style={{ width }}
              className={`relative flex touch-none select-none flex-col items-center justify-center gap-0.5 rounded border ${height} ${touch ? "p-0.5" : "px-1 py-1.5"} ${
                id === current ? "border-cyan-300 bg-cyan-500/35 shadow-[0_0_12px_rgba(103,232,249,0.6)]" : "border-white/20 bg-black/50 opacity-70"
              }`}
            >
              {icon}
              {dual && icon}
              {!touch && <span className="absolute left-0.5 top-0 text-[9px] leading-none text-white/60">{i + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
