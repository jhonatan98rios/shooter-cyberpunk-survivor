import { WEAPON_SLOTS, WEAPONS, type WeaponId } from "../config/weapons";

// The weapon selector, at the bottom centre over the health bar. Number keys and the mouse wheel do the same.
// On touch the slots shrink to fit between the move stick and the buttons.
export function WeaponBar({ current, touch, onSelect }: { current: WeaponId; touch: boolean; onSelect: (id: WeaponId) => void }) {
  return (
    <div className="absolute bottom-[4.5rem] left-1/2 z-20 -translate-x-1/2 text-center font-mono uppercase tracking-widest">
      <div className="pointer-events-none mb-1 text-xs text-cyan-300 [text-shadow:0_0_6px_#000]">{WEAPONS[current].name}</div>
      <div className="flex gap-1">
        {WEAPON_SLOTS.map((id, i) => {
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
              style={{ width: touch ? "clamp(26px, calc((100vw - 460px) / 10), 56px)" : "clamp(28px, 6vw, 60px)" }}
              className={`relative flex h-9 touch-none select-none flex-col items-center justify-center gap-0.5 rounded border px-1 py-1.5 ${
                id === current ? "border-cyan-300 bg-cyan-500/35 shadow-[0_0_12px_rgba(103,232,249,0.6)]" : "border-white/20 bg-black/50 opacity-70"
              }`}
            >
              {icon}
              {dual && icon}
              {!touch && <span className="absolute left-0.5 top-0 text-[9px] leading-none text-white/60">{(i + 1) % 10}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
