import { useEffect, useState } from "react";

// False for a moment (ms) after a screen opens: a click or tap meant for the game, or for the screen before, must not choose.
export function useReady(guard: number) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), guard);
    return () => clearTimeout(t);
  }, [guard]);
  return ready;
}
