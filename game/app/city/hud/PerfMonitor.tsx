"use client";

import { useEffect, useRef } from "react";
import type { Game } from "../game/game";

// The fps monitor (settings menu, or ?stats in the URL). Written straight to the DOM twice a second, so
// that measuring costs next to nothing.
//   58 fps · 17.2 ms · worst 24 · cpu 6.1     cpu near the frame time: the CPU is the limit, else the GPU
//   low · 780x360 · 92 draws · 140k tris

export function PerfMonitor({ game, quality }: { game: () => Game | null; quality: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const s = game()?.stats();
      if (!s || !ref.current || s.fps === 0) return;
      ref.current.textContent =
        `${s.fps.toFixed(0)} fps · ${s.frameMs.toFixed(1)} ms · worst ${s.worstMs.toFixed(0)} · cpu ${s.cpuMs.toFixed(1)}\n` +
        `${quality} · ${s.width}x${s.height} · ${s.calls} draws · ${Math.round(s.triangles / 1000)}k tris`;
    }, 500);
    return () => clearInterval(id);
  }, [game, quality]);
  return <div ref={ref} className="pointer-events-none absolute left-1/2 top-1 z-30 -translate-x-1/2 whitespace-pre rounded bg-black/70 px-2 py-1 text-center font-mono text-[11px] leading-tight text-lime-300 empty:hidden" />;
}
