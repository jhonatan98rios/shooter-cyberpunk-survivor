// Landscape for touch play. Browsers only lock the orientation in fullscreen, and only from a user
// gesture, so enterLandscape() is called from the tap that starts playing. iOS Safari has no
// orientation lock (and no fullscreen on iPhone): there the page shows a "rotate your device" screen
// while portrait (RotateOverlay) and the game pauses (onPortrait).

type LockableOrientation = ScreenOrientation & { lock?: (o: "landscape") => Promise<void> };

export function enterLandscape() {
  const el = document.documentElement;
  const lock = () => (screen.orientation as LockableOrientation | undefined)?.lock?.("landscape").catch(() => {});
  if (!document.fullscreenElement && el.requestFullscreen) {
    el.requestFullscreen({ navigationUI: "hide" }).then(lock, () => {});
  } else lock();
}

export const isPortrait = () => window.matchMedia("(orientation: portrait)").matches;

// Calls fn(true) when the screen turns portrait and fn(false) when it turns back. Returns the cleanup.
export function onPortrait(fn: (portrait: boolean) => void): () => void {
  const mq = window.matchMedia("(orientation: portrait)");
  const cb = (e: MediaQueryListEvent) => fn(e.matches);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
