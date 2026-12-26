import type { HackHud, HackPrompt } from "../hacks/hacks";

// The implants on screen: the RAM as blocks, a bar for each hack that loads, what the one under the crosshair takes, and the
// dash, the hook and the eyes as they charge.

// dash, hook, eyes: 0..1, 1 is ready; null: he has none
export function ImplantPanel({ hack, dash, hook, eyes, touch }: { hack: HackHud | null; dash: number | null; hook: number | null; eyes: number | null; touch: boolean }) {
  const rows = (
    <>
      {dash !== null && <ChargeRow name="Dash" charge={dash} touch={touch} />}
      {hook !== null && <ChargeRow name="Hook" charge={hook} touch={touch} />}
      {eyes !== null && <ChargeRow name="Eyes" charge={eyes} touch={touch} />}
    </>
  );
  return (
    <div
      className={`pointer-events-none absolute z-10 font-mono uppercase text-cyan-200 [text-shadow:0_0_6px_#000] ${touch ? "w-[7.5rem] text-[10px] leading-none" : "bottom-28 right-6 w-44 text-xs tracking-widest"}`}
      style={touch ? { left: "calc(env(safe-area-inset-left) + 62px)", top: "calc(env(safe-area-inset-top) + 92px)" } : undefined}
    >
      {/* at the end that does not move when hacks load */}
      {touch && rows}
      {hack && <Ram hack={hack} touch={touch} />}
      {!touch && rows}
    </div>
  );
}

function ChargeRow({ name, charge, touch }: { name: string; charge: number; touch: boolean }) {
  const ready = charge === 1;
  return (
    <div className={`flex items-center gap-1.5 ${touch ? "mb-1.5" : "mt-1.5"} ${ready ? "" : "text-white/50"}`} role="img" aria-label={`${name} ${ready ? "ready" : "charging"}`}>
      <span>{name}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-black/60">
        <div className={`h-full ${ready ? "bg-cyan-400" : "bg-white/50"}`} style={{ width: `${charge * 100}%` }} />
      </div>
    </div>
  );
}

function Ram({ hack, touch }: { hack: HackHud; touch: boolean }) {
  const used = hack.loads.reduce((n, l) => n + l.ram, 0);
  return (
    <>
      <div className="flex items-center gap-1.5">
        <span>RAM</span>
        <div className="flex flex-1 gap-1" role="img" aria-label={`${hack.ram - used} of ${hack.ram} RAM free`}>
          {Array.from({ length: hack.ram }, (_, i) => (
            <span key={i} className={`flex-1 rounded-sm border ${touch ? "h-2" : "h-3"} ${i < hack.ram - used ? "border-cyan-200 bg-cyan-400" : "border-cyan-200/40 bg-black/50"}`} />
          ))}
        </div>
      </div>
      {hack.loads.map((l, i) => (
        <div key={i} className="mt-1.5">
          <div className="mb-0.5 flex justify-between">
            <span>{l.name}</span>
            <span>{l.left.toFixed(1)} s</span>
          </div>
          <div className="h-1 overflow-hidden rounded bg-black/60">
            <div className="h-full bg-cyan-300" style={{ width: `${l.share * 100}%` }} />
          </div>
        </div>
      ))}
    </>
  );
}

// Under the crosshair.
export function HackPromptLine({ prompt, touch }: { prompt: HackPrompt; touch: boolean }) {
  return (
    <div className={`pointer-events-none absolute left-1/2 top-[56%] z-10 -translate-x-1/2 whitespace-nowrap font-mono text-xs uppercase tracking-widest [text-shadow:0_0_6px_#000] ${prompt.ready ? "text-cyan-300" : "text-white/40"}`}>
      {touch ? "" : "E · "}Hack {prompt.name} · {prompt.ram} RAM
    </div>
  );
}
