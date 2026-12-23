// Fullscreen and landscape for touch play.
// - Browsers allow fullscreen only from a user gesture or while the device turns. For a finger the
//   gesture is lifting it (pointerup, click): a touch pointerdown is refused.
// - Turning the phone to landscape enters fullscreen and turning it upright leaves it (followRotation).
// - The orientation is locked only from the rotate screen (enterLandscape), for phones with auto-rotate
//   off: while it is locked the page never hears that the phone turned back.
// Browsers without these APIs (iPhone) just keep the page as it is.

type LockableOrientation = ScreenOrientation & { lock?: (o: "landscape") => Promise<void> };

const PORTRAIT = "(orientation: portrait)";
const orientation = () => screen.orientation as LockableOrientation | undefined;

export async function enterFullscreen(): Promise<void> {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  try {
    await el.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // refused: the next tap that starts playing asks again
  }
}

export async function exitFullscreen(): Promise<void> {
  if (!document.fullscreenElement) return;
  try {
    await document.exitFullscreen();
  } catch {
    // already out
  }
}

export async function enterLandscape(): Promise<void> {
  await enterFullscreen();
  try {
    await orientation()?.lock?.("landscape");
  } catch {
    // no lock here: the player turns the phone
  }
}

// Fullscreen follows the device. It must run inside the screen.orientation event, the one browsers
// accept in place of a gesture. Returns the cleanup.
export function followRotation(): () => void {
  const o = orientation();
  if (!o?.addEventListener) return () => {};
  const cb = () => void (o.type.startsWith("portrait") ? exitFullscreen() : enterFullscreen());
  o.addEventListener("change", cb);
  return () => o.removeEventListener("change", cb);
}

export const isPortrait = () => window.matchMedia(PORTRAIT).matches;

// Calls fn(true) when the screen turns portrait and fn(false) when it turns back. Returns the cleanup.
export function onPortrait(fn: (portrait: boolean) => void): () => void {
  const mq = window.matchMedia(PORTRAIT);
  const cb = (e: MediaQueryListEvent) => fn(e.matches);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
