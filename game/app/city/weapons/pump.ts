import { easeInOut } from "../core/math";
import type { PumpAction } from "./types";

// The pump of the shotgun as a function of the time since the shot. The viewmodel moves the parts.

// 0 at rest, 1 pulled all the way back.
export function pumpAt(p: PumpAction, t: number) {
  const opened = p.delay + p.back;
  const closing = opened + p.hold;
  if (t <= p.delay || t >= closing + p.forward) return 0;
  if (t < opened) return easeInOut((t - p.delay) / p.back);
  if (t <= closing) return 1;
  return 1 - easeInOut((t - closing) / p.forward);
}

// The ends of the two strokes, s after the shot: it opens (and the shell flies out), then it shuts.
export const pumpOpens = (p: PumpAction) => p.delay + p.back;
export const pumpShuts = (p: PumpAction) => pumpOpens(p) + p.hold + p.forward;
