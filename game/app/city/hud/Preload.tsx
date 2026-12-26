"use client";

import { useEffect } from "react";

// Shows nothing: downloads the game's files while the menu is open (game/preload.ts), once the menu itself has loaded.
export function Preload() {
  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData) return;
    let left = false;
    let stop = () => {};
    const start = async () => {
      const { preload } = await import("../game/preload");
      if (left) return;
      stop = preload();
      await import("@dimforge/rapier3d-compat"); // the physics of the falling buildings, 1.6 MB
    };
    const run = () => void start().catch(() => {}); // the game loads by itself whatever is missing
    if (document.readyState === "complete") run();
    else window.addEventListener("load", run, { once: true });
    return () => {
      left = true;
      window.removeEventListener("load", run);
      stop();
    };
  }, []);
  return null;
}
