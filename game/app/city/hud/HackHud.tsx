import type { HackHud, HackPrompt } from "../hacks/hacks";

// The hacks on screen: the RAM as blocks, a bar for each hack that loads, and what the one under the crosshair takes.

export function RamPanel({ hack, touch }: { hack: HackHud; touch: boolean }) {
  const used = hack.loads.reduce((n, l) => n + l.ram, 0);
  return (
    <div
      className={`pointer-events-none absolute z-10 font-mono uppercase text-cyan-200 [text-shadow:0_0_6px_#000] ${touch ? "w-[7.5rem] text-[10px] leading-none" : "bottom-28 right-6 w-44 text-xs tracking-widest"}`}
      style={touch ? { left: "calc(env(safe-area-inset-left) + 62px)", top: "calc(env(safe-area-inset-top) + 92px)" } : undefined}
    >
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
    </div>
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
