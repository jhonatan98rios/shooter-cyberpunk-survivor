import { useEffect, useRef, useState } from "react";
import { loudness } from "../core/audio";
import { useSettings } from "./SettingsMenu";

// The video that opens a level, in place of a loading screen. Space or the button skip it, but only once the level has
// loaded (ready). It closes by itself when it is over and the level is ready. As loud as the music; iOS only knows on and off.
export function Cutscene({ src, ready, onDone }: { src: string; ready: boolean; onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [over, setOver] = useState(false); // it reached the end, or could not be played
  const [muted, setMuted] = useState(false);

  const { music } = useSettings();

  useEffect(() => {
    const v = video.current!;
    v.volume = loudness(music);
    v.muted = muted || music === 0;
  }, [music, muted]);

  useEffect(() => {
    const v = video.current!;
    v.play().catch((err: DOMException) => {
      if (err.name !== "NotAllowedError") return; // a broken file says so in onError; a play cut short by leaving is fine
      // the page was opened from its address, without a click: browsers only allow it without sound
      v.muted = true;
      setMuted(true);
      v.play().catch(() => setOver(true));
    });
    return () => v.pause();
  }, []);

  useEffect(() => {
    if (over && ready) onDone();
  }, [over, ready, onDone]);

  useEffect(() => {
    // before the game sees the key: there Space is the jump and the handbrake
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (ready && !e.repeat) onDone();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [ready, onDone]);

  const unmute = () => {
    video.current!.muted = false;
    setMuted(false);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Cutscene" className="absolute inset-0 z-40 bg-black">
      <video ref={video} src={src} playsInline preload="auto" disablePictureInPicture onEnded={() => setOver(true)} onError={() => setOver(true)} className="h-full w-full object-contain" />
      {over && !ready && <Spinner />}
      {muted && music > 0 && !over && (
        <button type="button" onClick={unmute} className={`${BUTTON} left-4 sm:left-6`}>
          Sound on
        </button>
      )}
      {ready && (
        <button type="button" onClick={onDone} className={`${BUTTON} right-4 sm:right-6`}>
          Skip <span className="text-xs text-white/60 pointer-coarse:hidden">[Space]</span>
        </button>
      )}
    </div>
  );
}

const BUTTON = "absolute bottom-4 min-h-12 rounded-md border border-cyan-400/60 bg-black/60 px-5 py-2 text-sm font-semibold tracking-widest text-cyan-300 uppercase hover:bg-cyan-400/20 sm:bottom-6";

// Still loading, with no video to look at.
export function Spinner() {
  return (
    <div role="status" aria-label="Loading" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className="size-8 animate-spin rounded-full border-2 border-cyan-400/25 border-t-cyan-300" />
    </div>
  );
}
