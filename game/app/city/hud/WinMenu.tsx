import Link from "next/link";
import { UPGRADES } from "../config/progression";
import { STARS } from "../config/threat";
import { LEVELS, nextLevel } from "../config/levels";
import type { Threat } from "../game/director";
import { dollars } from "../game/earnings";
import type { MapName } from "../maps/names";
import { Badge } from "./Badge";
import { clock } from "./Hud";
import { useReady } from "./use-ready";

// He has won the map: flee with the money, or fight on in the same run. The game waits while it is open.
// first: it is the first time, so there is something new to tell.
export function WinMenu({ map, first, threat, money, onFlee, onFight }: { map: MapName; first: boolean; threat: Threat; money: number; onFlee: () => void; onFight: () => void }) {
  const ready = useReady(UPGRADES.guard);
  const { name } = LEVELS.find((l) => l.map === map)!;
  const next = nextLevel(map);
  return (
    <div role="dialog" aria-modal="true" aria-label="You survived" className="absolute inset-0 z-30 flex overflow-y-auto bg-black/75 p-3 font-mono uppercase tracking-widest">
      <div className="m-auto flex flex-col items-center gap-3 text-center">
        <div className="text-2xl font-bold text-amber-300">You survived {name}</div>
        <Badge name={name} className="h-20" />
        {first && <div className="text-sm text-cyan-300">New badge{next && ` · ${next.name} unlocked`}</div>}
        <div className="text-xs text-white/60">
          {clock(threat.time)} · {clock(threat.lastStarTime)} at {STARS.length} stars · <span className="text-emerald-300">{dollars(money)}</span>
        </div>
        <div className="flex gap-4">
          <Link href="/" onClick={onFlee} aria-disabled={!ready} tabIndex={ready ? undefined : -1} className={`${CARD} border-cyan-400/70 hover:bg-cyan-500/25 ${ready ? "" : "pointer-events-none opacity-40"}`}>
            <Choice title="Flee" text="Take the money and go back to the menu" color="text-cyan-300" />
          </Link>
          <button type="button" disabled={!ready} onClick={onFight} className={`${CARD} border-rose-400/70 uppercase hover:bg-rose-500/25 disabled:opacity-40`}>
            <Choice title="Fight" text="Stay. They only get stronger" color="text-rose-400" />
          </button>
        </div>
      </div>
    </div>
  );
}

const CARD = "flex w-40 flex-col items-center justify-center gap-2 rounded-lg border-2 bg-black/70 p-4 transition-opacity duration-200 sm:w-52";

function Choice({ title, text, color }: { title: string; text: string; color: string }) {
  return (
    <>
      <span className={`text-2xl font-bold ${color}`}>{title}</span>
      <span className="text-[11px] tracking-wide text-white/70 normal-case">{text}</span>
    </>
  );
}
