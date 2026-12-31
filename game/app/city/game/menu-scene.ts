import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MENU } from "../config/menu";
import { qualityWithout, type EffectName, type QualityName, type ResolutionName } from "../config/quality";
import { RENDER } from "../config/render";
import { closeAudio } from "../core/audio";
import { setGround } from "../core/ground";
import { createHitWorld } from "../core/hits";
import { simplifyMaterials } from "../core/simple-materials";
import { disposeObject } from "../core/three-utils";
import { DOWNTOWN } from "../maps/downtown";
import { createHaze } from "../world/haze";
import { addLighting } from "../world/lighting";
import { createLightning } from "../world/lightning";
import { createLots } from "../world/lots";
import { buildEnvironment, createLightPools } from "../world/neon";
import { createPuddles } from "../world/puddles";
import { createRain } from "../world/rain";
import { createRenderer } from "../world/renderer";
import { createStorm } from "../world/storm";
import { createRainSound, playThunder } from "../world/weather-sounds";
import { DRACO_PATH } from "./preload";

// The city behind the main menu, always downtown: the same street, buildings, neon and weather as the game (game.ts),
// with nobody in it: no physics, enemies, cars or weapon. Numbers in config/menu.ts.

export type MenuSceneOptions = {
  quality: QualityName;
  resolution: ResolutionName;
  off: EffectName[];
  calm: boolean; // the player asked for less motion: the camera stands still and there is no lightning
  onReady: () => void; // the first frame is on the canvas
  onError: (err: unknown) => void; // nothing to show, or no longer
};

export type MenuScene = { setResolution: (r: ResolutionName) => void; dispose: () => void };

const FRAME = 1000 / MENU.fps;

// Throws when there is no WebGL.
export function createMenuScene(container: HTMLElement, { quality: name, resolution, off, calm, onReady, onError }: MenuSceneOptions): MenuScene {
  const quality = qualityWithout(name, off);
  const sky = quality.post === "inline" ? RENDER.skyInline : RENDER.sky;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.FogExp2(sky, quality.fogDensity);
  const camera = new THREE.PerspectiveCamera(MENU.camera.fov, 1, RENDER.camera.near, quality.viewDistance);
  const gfx = createRenderer(container, scene, camera, quality, resolution);
  const canvas = gfx.renderer.domElement;

  const { position, target, sway } = MENU.camera;
  const lookAt = new THREE.Vector3();
  const place = (t: number) => {
    const wave = (axis: 0 | 1 | 2) => Math.sin((t * Math.PI * 2) / sway.period[axis]);
    camera.position.set(position[0] + wave(0) * sway.position[0], position[1] + wave(1) * sway.position[1], position[2] + wave(2) * sway.position[2]);
    lookAt.set(target[0] + wave(0) * sway.target[0], target[1] + wave(1) * sway.target[1], target[2] + wave(2) * sway.target[2]);
    camera.lookAt(lookAt);
  };
  place(0);

  // ---- world ---- (the builders also want to know what bullets hit and where people cannot walk: nobody asks here)
  const map = DOWNTOWN;
  setGround(null);
  const hits = createHitWorld();
  const lighting = addLighting(scene, map, hits, quality);
  const street = map.buildStreet({ shafts: quality.lampShafts, lampGlow: quality.lampGlow });
  scene.add(street.group);
  const puddles = quality.puddles && map.puddles ? createPuddles(map.puddles, quality.rain > 0) : null;
  if (puddles) scene.add(puddles.mesh);
  if (quality.simpleMaterials) simplifyMaterials(scene);
  else scene.environment = buildEnvironment(gfx.renderer);
  scene.environmentIntensity = RENDER.environmentIntensity;
  const neon = map.buildNeon();
  scene.add(neon.group);
  const haze = quality.haze > 0 ? createHaze({ lamps: street.lampHeads, neon: neon.points, leds: neon.leds }, quality) : null;
  if (haze) scene.add(haze.mesh);
  const pools = createLightPools(scene, street.lampHeads, neon.points, quality);
  const rain = quality.rain > 0 ? createRain(camera, map, pools.lights, quality.rain, () => canvas.height) : null;
  if (rain) scene.add(rain.group);
  const rainSound = rain ? createRainSound() : null;
  const storm = rain && !calm ? createStorm(Math.random, MENU.storm) : null;
  const lightning = storm ? createLightning(quality.viewDistance) : null;
  if (lightning) scene.add(lightning.mesh);
  const lots = createLots(scene, map.lots, hits, [], quality, RENDER.puddles.mirrorRange);
  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_PATH);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  let disposed = false;
  let raf = 0;
  let played = 0; // s
  let last = 0;

  const drawMirror = puddles
    ? () => {
        if (rain) rain.group.visible = false;
        puddles.drawMirror(gfx.renderer, scene, camera);
        if (rain) rain.group.visible = true;
      }
    : undefined;

  const frame = (dt: number) => {
    played += dt;
    if (!calm) place(played);
    pools.update(dt, camera.position);
    puddles?.update(played);
    haze?.update(played);
    rain?.update(dt, camera.position);
    // browsers allow no sound before the first click or key on the page
    const audible = navigator.userActivation?.hasBeenActive ?? false;
    if (audible) rainSound?.play();
    if (storm && lightning) {
      const { flash, thunder } = storm.update(dt);
      const { turn, spread } = MENU.storm.gap;
      if (flash) lightning.flash({ ...flash, turn: turn + flash.turn * spread }, camera); // elsewhere the towers hide it
      if (thunder && audible) playThunder(thunder);
      lightning.update(dt, camera.position);
    }
    lots.cull(camera);
    gfx.render(drawMirror);
  };

  // A hidden tab gets no animation frames: everything waits, and the rain falls silent by itself.
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const since = now - last;
    if (since < FRAME - 2) return; // 2 ms: the frames of the screen are never exactly on time
    last = now;
    frame(Math.min(since / 1000, 0.1));
  };

  const fail = (err: unknown) => {
    if (disposed) return;
    cancelAnimationFrame(raf);
    onError(err);
  };
  const onLost = () => fail(new Error("the WebGL context was lost"));
  canvas.addEventListener("webglcontextlost", onLost);

  (async () => {
    if (!(await lots.load(loader, () => disposed)) || disposed) return;
    await gfx.warmup([], new THREE.Scene()).catch((err) => console.warn("shader warm-up failed, they will build on first use", err));
    if (disposed) return;
    frame(0);
    last = performance.now();
    raf = requestAnimationFrame(tick);
    onReady();
  })().catch(fail);

  return {
    setResolution: gfx.setResolution,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onLost);
      rainSound?.dispose();
      closeAudio();
      pools.dispose();
      disposeObject(neon.group);
      (scene.environment as THREE.Texture | null)?.dispose();
      draco.dispose();
      lots.dispose();
      puddles?.dispose();
      haze?.dispose();
      rain?.dispose();
      lightning?.dispose();
      disposeObject(street.group);
      lighting.dispose();
      gfx.dispose();
    },
  };
}
