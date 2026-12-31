"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { QUALITY_NAMES, RESOLUTION_NAMES, type QualityName } from "../config/quality";
import { setVolumes } from "../core/audio";
import { SERVER_SETTINGS, settings } from "../game/settings";
import { playClick } from "../weapons/sounds";

// Settings: a button that opens the panel. Used by the main menu and by the pause screen.
// The volumes, resolution and the fps monitor change at once. Quality rebuilds the game, so in game (onRestart given) it
// is only a choice until "Apply & restart" is pressed.

export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get, () => SERVER_SETTINGS);

// Keeps the sound at the volumes he chose. Every page that makes a sound calls it.
export function useVolumes() {
  const { music, effects } = useSettings();
  useEffect(() => setVolumes({ music, effects }), [music, effects]);
}

const QUALITY_HINT: Record<QualityName, string> = {
  low: "For the weakest phones. No shadows, lights, reflections or rain, short view distance.",
  medium: "For phones. Adds neon light, rain and richer colours.",
  high: "For fast phones and laptops. Adds glow, shadows and detailed materials.",
  max: "Everything on, with the heaviest rain and puddles with real reflections. For a computer with a graphics card.",
};

export function SettingsButton({ className, onRestart }: { className: string; onRestart?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Settings
      </button>
      {open && <SettingsPanel onClose={() => setOpen(false)} onRestart={onRestart} />}
    </>
  );
}

function SettingsPanel({ onClose, onRestart }: { onClose: () => void; onRestart?: () => void }) {
  const s = useSettings();
  const [picked, setPicked] = useState<QualityName | null>(null);
  const quality = picked ?? s.quality;
  const pending = quality !== s.quality;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 text-white">
      <div role="dialog" aria-modal="true" aria-label="Settings" className="max-h-full w-full max-w-md touch-pan-y overflow-y-auto rounded-lg border border-cyan-400/60 bg-[#0b0a1a] p-4">
        <h2 className="mb-3 text-lg font-bold tracking-widest text-cyan-300 uppercase">Settings</h2>

        <Row label="Quality" hint={s.qualityForced ? "Set by the page address (?quality=)." : QUALITY_HINT[quality]}>
          {QUALITY_NAMES.map((q) => (
            <Choice key={q} on={q === quality} disabled={s.qualityForced} onClick={() => (onRestart ? setPicked(q) : settings.set({ quality: q }))}>
              {q}
            </Choice>
          ))}
        </Row>
        <Row label="Resolution" hint="Lower is faster. Never above what the screen has.">
          {RESOLUTION_NAMES.map((r) => (
            <Choice key={r} on={r === s.resolution} onClick={() => settings.set({ resolution: r })}>
              {r}
            </Choice>
          ))}
        </Row>
        <Row label="FPS monitor">
          <Choice on={!s.stats} onClick={() => settings.set({ stats: false })}>
            off
          </Choice>
          <Choice on={s.stats} onClick={() => settings.set({ stats: true })}>
            on
          </Choice>
        </Row>

        <Volume label="Music" value={s.music} onChange={(music) => settings.set({ music })} />
        <Volume
          label="Effects"
          value={s.effects}
          onChange={(effects) => {
            settings.set({ effects });
            setVolumes({ music: s.music, effects }); // now, not after the render: the click tells how loud it is
            playClick();
          }}
        />

        <div className="mt-4 flex justify-end gap-2 text-sm font-semibold tracking-wide uppercase">
          <button type="button" onClick={onClose} className="rounded-md border border-white/30 px-4 py-2 hover:bg-white/10">
            {pending ? "Cancel" : "Close"}
          </button>
          {pending && (
            <button
              type="button"
              onClick={() => {
                settings.set({ quality });
                onClose();
                onRestart?.();
              }}
              className="rounded-md bg-cyan-700 px-4 py-2 hover:bg-cyan-600"
            >
              Apply &amp; restart
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Volume({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const percent = Math.round(value * 100);
  return (
    <label className="mb-3 block">
      <span className="flex justify-between text-xs tracking-widest text-white/70 uppercase">
        {label}
        <span className="tabular-nums">{percent}%</span>
      </span>
      <input type="range" min={0} max={100} step={5} value={percent} onChange={(e) => onChange(Number(e.target.value) / 100)} aria-valuetext={`${percent}%`} className="h-9 w-full cursor-pointer accent-cyan-400" />
    </label>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-xs tracking-widest text-white/70 uppercase">{label}</div>
      <div role="group" aria-label={label} className="flex gap-2">
        {children}
      </div>
      {hint && <div className="mt-1 text-xs text-white/50">{hint}</div>}
    </div>
  );
}

function Choice({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex-1 rounded-md border px-2 py-2 text-sm font-semibold tracking-wide uppercase disabled:opacity-50 ${
        on ? "border-cyan-300 bg-cyan-500/40" : "border-white/25 bg-white/5 hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}
