import { isEffectName, isQualityName, isResolutionName, type EffectName, type QualityName, type ResolutionName } from "../config/quality";
import { isMapName, type MapName } from "../maps/names";

// The player's graphics settings: read from localStorage once, saved on every change. Same store shape as
// hud-store.ts, for useSyncExternalStore. The URL wins over what is saved: `?quality=`, `?off=` and `?stats`.
// `?map=` chooses the map, `?mode=fps` starts in first person; neither is saved.

export type Settings = {
  quality: QualityName;
  resolution: ResolutionName;
  stats: boolean; // the fps monitor
  qualityForced: boolean; // the URL chose the quality: the menu cannot change it
  off: EffectName[]; // parts of the tier switched off by the URL, for testing
  map: MapName;
  firstPerson: boolean; // the page opens in first person, as "Play" does (`?mode=fps`)
};

const KEY = "cyberpsycho-settings";
export const SERVER_SETTINGS: Settings = { quality: "max", resolution: "native", stats: false, qualityForced: false, off: [], map: "downtown", firstPerson: false };

// `search` is location.search, `coarsePointer` is matchMedia("(pointer: coarse)").matches, `saved` is the stored JSON.
export function resolveSettings(search: string, coarsePointer: boolean, saved: string | null): Settings {
  let s: Partial<Record<keyof Settings, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(saved ?? "{}");
    if (parsed && typeof parsed === "object") s = parsed;
  } catch {
    // damaged entry: use the defaults
  }
  const url = new URLSearchParams(search);
  const forced = url.get("quality");
  const map = url.get("map");
  const own = isQualityName(s.quality) ? s.quality : coarsePointer ? "low" : "max";
  return {
    quality: isQualityName(forced) ? forced : own,
    resolution: isResolutionName(s.resolution) ? s.resolution : coarsePointer ? "720p" : "native",
    stats: url.has("stats") || s.stats === true,
    qualityForced: isQualityName(forced),
    off: (url.get("off") ?? "").split(",").filter(isEffectName),
    map: isMapName(map) ? map : "downtown",
    firstPerson: url.get("mode") === "fps",
  };
}

// Storage can be blocked (private mode): the settings then last until the page is closed.
function readSaved(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

let state: Settings | null = null;
let readFor = ""; // the URL the state was read for
const subs = new Set<() => void>();

export const settings = {
  get(): Settings {
    const { search } = window.location;
    if (!state || search !== readFor) {
      state = resolveSettings(search, window.matchMedia("(pointer: coarse)").matches, readSaved());
      readFor = search;
    }
    return state;
  },
  set(patch: Partial<Pick<Settings, "quality" | "resolution" | "stats">>) {
    state = { ...settings.get(), ...patch };
    try {
      // only what the player chose: a value forced by the URL is not saved
      const saved: unknown = JSON.parse(readSaved() ?? "{}");
      window.localStorage.setItem(KEY, JSON.stringify({ ...(saved && typeof saved === "object" ? saved : {}), ...patch }));
    } catch {
      // see readSaved
    }
    subs.forEach((f) => f());
  },
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  },
};
