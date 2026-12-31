"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { INFINITE_MONEY } from "./config/economy";
import { LEVELS } from "./config/levels";
import { createGame, type Game } from "./game/game";
import { createHudStore } from "./game/hud-store";
import { settings } from "./game/settings";
import { MAPS } from "./maps";
import type { ViewName } from "./maps/downtown/plan";
import { BossBar, AmmoCounter, BuildingBar, CarBar, Crosshair, DeathScreen, HealthBar, HitMarker, HurtFlash, ScopeOverlay, StartOverlay, ThreatBar, TouchCorner, TouchStatus, XpBar } from "./hud/Hud";
import { Cutscene, Spinner } from "./hud/Cutscene";
import { useProfile } from "./hud/ShopMenu";
import { HackPromptLine, ImplantPanel } from "./hud/HackHud";
import { PerfMonitor } from "./hud/PerfMonitor";
import { SettingsButton, useSettings, useVolumes } from "./hud/SettingsMenu";
import { UpgradeMenu } from "./hud/UpgradeMenu";
import { WinMenu } from "./hud/WinMenu";
import { WeaponBar } from "./hud/WeaponBar";
import { drawStick, RotateOverlay, TouchControls } from "./hud/TouchControls";

const VIEW_LABELS: [ViewName, string][] = [
  ["aerial", "Aerial"],
  ["street", "Street (1.70 m)"],
  ["avenue2", "Avenue 2 (1.70 m)"],
  ["intersection", "Crossing"],
  ["cross", "Alley"],
  ["bend", "Bend"],
  ["top", "Plan"],
];

// The /city page: mounts the game (game/game.ts) and draws the toolbar and the HUD. The toolbar is
// for development, on desktop only, and hidden while playing. With touch controls the menu link hides too while
// playing (thumbs land there); pause shows it.
export default function CityAvenue() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const hurtRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const stickBaseRef = useRef<HTMLDivElement>(null);
  const stickKnobRef = useRef<HTMLDivElement>(null);
  const [hud] = useState(createHudStore);
  const { status, message, mode, engaged, touch, toggles, crouched, pedals, portrait, ammo, car, boss, building, hack, canJump, dash, hook, eyes, hp, maxHp, progress, upgrade, win, threat, kills, money, dead } = useSyncExternalStore(hud.subscribe, hud.get, hud.get);
  const { quality, resolution, stats, off, map, firstPerson } = useSettings();
  useVolumes();
  const { money: balance } = useProfile();
  const shownMoney = INFINITE_MONEY ? balance : money; // while playing. Else what this run has made
  const [run, setRun] = useState(0); // counts restarts: a new quality needs a new game
  const [watched, setWatched] = useState(false); // the cutscene of the level. Restart does not play it again
  const endCutscene = useCallback(() => setWatched(true), []);
  const cutscene = firstPerson && !watched && status !== "error" ? LEVELS.find((l) => l.map === map)?.cutscene : undefined;
  const covered = !!cutscene;
  const getGame = useCallback(() => gameRef.current, []);
  const playing = mode === "fps" && engaged && !dead;
  const driving = !!car?.driving;
  const touchPlay = touch && playing;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // read from the store, not from the render: on the first render React still has the server's values
    const { quality, resolution, off, map } = settings.get();
    const game = createGame(container, hud, { map: MAPS[map], name: map, quality, resolution, off }, (f) => {
      if (hurtRef.current) hurtRef.current.style.opacity = String(f.hurt);
      if (hitRef.current) {
        hitRef.current.style.opacity = String(f.hit);
        hitRef.current.style.color = f.hitKill ? "#fb7185" : "#ffffff";
      }
      drawStick(f.stick, stickBaseRef.current, stickKnobRef.current);
    });
    gameRef.current = game;
    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [hud, run]);

  useEffect(() => {
    gameRef.current?.setCovered(covered);
  }, [covered, run]);

  // Next.js keeps this page as it was while he is in the menu: without this the next level would open without its cutscene
  useLayoutEffect(() => () => setWatched(false), []);

  useEffect(() => {
    gameRef.current?.setResolution(settings.get().resolution);
  }, [resolution]);

  return (
    <div className="game-surface relative h-dvh w-screen bg-[#1b1636] text-white">
      <div ref={containerRef} className="absolute inset-0" />
      {/* pointer-coarse: a phone must not show it while the page loads, before the game says it is touch */}
      <div className={`absolute left-4 top-4 z-10 flex flex-col gap-2 pointer-coarse:hidden ${touch || playing || upgrade || win ? "hidden" : ""}`}>
        <div className="pointer-events-none rounded-md bg-black/50 px-3 py-2 text-sm tracking-wide text-cyan-300 uppercase">
          Avenue (test)
        </div>
        <div className="flex flex-wrap gap-2">
          {VIEW_LABELS.filter(([v]) => v in MAPS[map].views).map(([v, label]) => (
            <button
              key={v}
              onClick={() => gameRef.current?.setView(v)}
              className="rounded-md bg-black/50 px-3 py-1.5 text-xs tracking-wide text-white hover:bg-black/70"
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => gameRef.current?.setMode(mode === "fps" ? "orbit" : "fps")}
            className={`rounded-md px-3 py-1.5 text-xs tracking-wide text-white hover:bg-black/70 ${mode === "fps" ? "bg-cyan-700/70" : "bg-black/50"}`}
          >
            Walk (FPS)
          </button>
        </div>
      </div>
      {mode === "fps" && status === "ready" && (
        <>
          <HurtFlash flashRef={hurtRef} />
          {!driving && (
            <>
              <HitMarker markerRef={hitRef} />
              {ammo.scoped && <ScopeOverlay />}
              <Crosshair ammo={ammo} />
              {!touch && <AmmoCounter ammo={ammo} />}
            </>
          )}
          {(hack || dash !== null || hook || eyes !== null) && !dead && (!touch || playing) && <ImplantPanel hack={hack} dash={dash} hook={hook?.charge ?? null} eyes={eyes} touch={touch} />}
          {hack?.prompt && playing && <HackPromptLine prompt={hack.prompt} touch={touch} />}
          {!touch && (
            <>
              {car && !dead && <CarBar car={car} />}
              <HealthBar hp={hp} maxHp={maxHp} />
              <XpBar progress={progress} />
            </>
          )}
          {touchPlay && <TouchStatus hp={hp} maxHp={maxHp} progress={progress} car={car} />}
          {playing && !touch && <ThreatBar threat={threat} kills={kills} money={shownMoney} low={stats} />}
          {playing && building && <BuildingBar building={building} raised={!!car} touch={touch} />}
          {playing && boss && <BossBar boss={boss} low={stats} touch={touch} />}
          {touchPlay && (
            <TouchCorner low={stats}>
              <ThreatBar threat={threat} kills={kills} money={shownMoney} touch />
              {!driving && <AmmoCounter ammo={ammo} touch />}
            </TouchCorner>
          )}
          {!dead && !driving && !upgrade && !win && (!touch || playing) && <WeaponBar current={ammo.weapon} owned={ammo.owned} touch={touch} onSelect={(id) => gameRef.current?.selectWeapon(id)} />}
          {touchPlay && (
            <TouchControls input={() => gameRef.current?.touch} toggles={toggles} crouched={crouched} pedals={pedals} car={car} hack={!!hack} jump={canJump} hook={hook} canHack={!!hack?.prompt?.ready} baseRef={stickBaseRef} knobRef={stickKnobRef} />
          )}
          {touch && portrait && <RotateOverlay onTap={() => gameRef.current?.landscape()} />}
          {dead && <DeathScreen threat={threat} level={progress.level} kills={kills} money={money} balance={balance} onRestart={() => gameRef.current?.restart()} />}
          {upgrade && !dead && <UpgradeMenu key={`${upgrade.level}-${upgrade.choices}`} menu={upgrade} owned={ammo.owned} onPick={(u, slot) => gameRef.current?.takeUpgrade(u, slot)} />}
          {win && !dead && <WinMenu map={map} first={win.first} threat={threat} money={money} onFlee={() => gameRef.current?.flee()} onFight={() => gameRef.current?.fight()} />}
          {!engaged && !dead && !upgrade && !win && <StartOverlay touch={touch} hack={!!hack} jump={canJump} dash={dash !== null} hook={!!hook} eyes={eyes !== null} />}
        </>
      )}
      {!touchPlay && !upgrade && !win && !cutscene && (
        <div className="absolute bottom-4 left-4 z-20 flex gap-2 sm:bottom-6 sm:left-6">
          <Link
            href="/"
            className="rounded-md border border-cyan-400/60 bg-black/50 px-3 py-1.5 text-sm font-semibold tracking-wide text-cyan-300 uppercase hover:bg-cyan-400/20"
          >
            ← Menu
          </Link>
          <SettingsButton
            className="rounded-md border border-cyan-400/60 bg-black/50 px-3 py-1.5 text-sm font-semibold tracking-wide text-cyan-300 uppercase hover:bg-cyan-400/20"
            onRestart={() => setRun((n) => n + 1)}
          />
        </div>
      )}
      {stats && <PerfMonitor game={getGame} quality={[quality, ...off].join(" -")} />}
      {status === "loading" && !cutscene && <Spinner />}
      {cutscene && <Cutscene key={cutscene} src={cutscene} ready={status === "ready"} onDone={endCutscene} />}
      {status === "error" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-6 text-center text-red-400">
          Failed to load the avenue: {message}
        </div>
      )}
    </div>
  );
}
