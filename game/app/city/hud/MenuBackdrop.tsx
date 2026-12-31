"use client";

import { useEffect, useRef, useState } from "react";
import { MENU } from "../config/menu";
import type { MenuScene } from "../game/menu-scene";
import { settings } from "../game/settings";
import { Preload } from "./Preload";
import { useSettings, useVolumes } from "./SettingsMenu";

// Behind the main menu: a still picture at once, then the city in 3D (game/menu-scene.ts) fades in over it. The
// picture stays on the low tier, with data saver on, and where the 3D fails. The rest of the game downloads after the city.
export function MenuBackdrop() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MenuScene | null>(null);
  const { quality, resolution } = useSettings();
  useVolumes(); // of the storm
  const [ready, setReady] = useState(false);
  const [settled, setSettled] = useState(false); // the city is in, or there will be none

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let left = false;
    const start = async () => {
      // read from the store, not from the render: on the first render React still has the server's values
      const { quality, resolution, off } = settings.get();
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (quality === "low" || connection?.saveData) return setSettled(true);
      const { createMenuScene } = await import("../game/menu-scene"); // Three.js: the buttons do not wait for it
      if (left) return;
      sceneRef.current = createMenuScene(container, {
        quality, resolution, off,
        calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onReady: () => {
          setReady(true);
          setSettled(true);
        },
        onError: fail,
      });
    };
    const fail = (err: unknown) => {
      if (left) return;
      console.warn("the menu has no 3D background", err);
      setReady(false);
      setSettled(true);
    };
    start().catch(fail);
    return () => {
      left = true;
      setReady(false);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [quality]);

  useEffect(() => {
    sceneRef.current?.setResolution(resolution);
  }, [resolution]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-cover bg-center" style={{ backgroundImage: `url(${MENU.still})` }}>
      <div ref={containerRef} className={`absolute inset-0 ${ready ? "opacity-100 transition-opacity duration-1000" : "opacity-0"}`} />
      {settled && <Preload />}
    </div>
  );
}
