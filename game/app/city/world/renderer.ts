import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { pixelRatioFor, type Quality, type ResolutionName } from "../config/quality";
import { RENDER } from "../config/render";
import type { WarmItem } from "../core/three-utils";
import { createGradePass, installInlineGrade } from "./grade";
import { OutlinePass } from "./outline";

// WebGL renderer plus the post-processing chain: world pass, optional viewmodel pass (the weapon,
// drawn over the world with the depth cleared), bloom, output. Resizes with the container.
// The low and medium quality tiers have no chain: world and weapon are drawn straight to the screen. On a phone every
// pass over the whole picture has to go through slow memory, so having none matters more than their maths.

export type RenderStats = { calls: number; triangles: number; width: number; height: number }; // of the last frame, all passes

export type Renderer = {
  renderer: THREE.WebGLRenderer;
  addViewmodel: (scene: THREE.Scene) => void; // call once; the pass starts disabled
  setViewmodel: (on: boolean) => void;
  // The sun shadow map is static (the sun never moves). Turn this on while something that casts a shadow
  // moves (the enemies): it is then redrawn every RENDER.sun.shadowInterval. Turning it on or off also
  // redraws once, so shadows of things that were removed disappear.
  setShadowsLive: (on: boolean) => void;
  redrawShadows: () => void; // a building is gone or back: a static shadow map is drawn once more
  // Builds every shader program the game will need (the scene as it is now, plus `items`, plus the
  // viewmodel scene) before the first real frame, so nothing compiles in the middle of a fight.
  warmup: (items: WarmItem[], viewScene: THREE.Scene) => Promise<void>;
  setResolution: (r: ResolutionName) => void; // takes effect at once
  setBlur: ((amount: number) => void) | null; // a blur towards the edges, 0 for none (world/grade.ts); null on the tiers without a last pass
  setFocus: (k: number) => void; // 0..1: everything that is not red goes dark and grey; nothing on the tiers without a last pass
  stats: () => RenderStats;
  // beforeDraw: extra renders that belong to the frame (the puddle mirror)
  render: (beforeDraw?: () => void) => void;
  dispose: () => void;
};

// The post-processing chain, drawn into a half-float target.
function createChain(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, quality: Quality) {
  const lite = quality.post === "lite";
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality.msaaSamples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const outline = quality.outline ? new OutlinePass(scene, camera) : null;
  if (outline) composer.addPass(outline); // before the viewmodel pass: the weapon gets no ink
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), RENDER.bloom.strength, RENDER.bloom.radius, RENDER.bloom.threshold);
  if (lite) {
    const setSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => setSize(w / 2, h / 2);
  }
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = createGradePass(lite);
  composer.addPass(grade);
  const chain = {
    composer,
    target,
    grade,
    viewPass: null as RenderPass | null,
    addView(viewScene: THREE.Scene) {
      const pass = new RenderPass(viewScene, camera);
      pass.clear = false;
      pass.clearDepth = true; // the weapon never sinks into walls
      pass.enabled = false;
      composer.insertPass(pass, outline ? 2 : 1); // after the world and its ink, before bloom
      chain.viewPass = pass;
    },
    dispose() {
      bloom.dispose();
      grade.dispose();
      outline?.dispose();
      composer.dispose();
      target.dispose();
    },
  };
  return chain;
}

export function createRenderer(container: HTMLElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, quality: Quality, startResolution: ResolutionName): Renderer {
  // No antialias on the canvas: everything is drawn into the composer's target (multisampled there) and the
  // last pass is a fullscreen quad, which has no edges. A multisampled canvas would only cost memory.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  let resolution = startResolution;
  renderer.info.autoReset = false; // several renders make one frame: reset by hand in render()
  renderer.shadowMap.enabled = quality.shadows !== "off";
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // see setShadowsLive
  if (quality.post === "inline") installInlineGrade();
  renderer.toneMapping = quality.post === "inline" ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  container.appendChild(renderer.domElement);

  const chain = quality.post === "none" || quality.post === "inline" ? null : createChain(renderer, scene, camera, quality);
  let view: THREE.Scene | null = null; // the weapon
  let viewOn = false;
  let shadowsLive = false;
  let shadowDirty = true;
  let shadowAt = 0;

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const ratio = pixelRatioFor(resolution, w, h, window.devicePixelRatio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    chain?.composer.setPixelRatio(ratio);
    chain?.composer.setSize(w, h);
  };
  resize();
  window.addEventListener("resize", resize);

  // One frame, all passes.
  const draw = () => {
    if (chain) {
      chain.composer.render();
      return;
    }
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    if (!view || !viewOn) return;
    renderer.autoClear = false;
    renderer.clearDepth(); // the weapon never sinks into walls
    renderer.render(view, camera);
    renderer.autoClear = true;
  };
  const setViewOn = (on: boolean) => {
    viewOn = on;
    if (chain?.viewPass) chain.viewPass.enabled = on;
  };

  return {
    renderer,
    addViewmodel(viewScene) {
      view = viewScene;
      chain?.addView(viewScene);
    },
    setViewmodel: setViewOn,
    setBlur: chain
      ? (amount) => {
          chain.grade.uniforms.blur.value = amount;
        }
      : null,
    setFocus(k) {
      if (chain) chain.grade.uniforms.focus.value = k;
    },
    setResolution(r) {
      resolution = r;
      resize();
    },
    stats() {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, width: size.x, height: size.y };
    },
    setShadowsLive(on) {
      if (quality.shadows !== "live") return;
      shadowsLive = on;
      shadowDirty = true;
    },
    redrawShadows() {
      if (quality.shadows !== "off") shadowDirty = true;
    },
    async warmup(items, viewScene) {
      for (const it of items) {
        it.object.position.y = -500; // under the ground, out of sight, still submitted to every pass
        it.object.traverse((o) => (o.frustumCulled = false)); // culled objects would never reach the warm-up frame
        scene.add(it.object);
      }
      try {
        // compileAsync builds the programs in parallel (KHR_parallel_shader_compile) and waits for them...
        // The programs depend on what is being drawn into: the screen gets tone mapping and sRGB output, the
        // composer's target does not. With a chain everything is drawn into the target, so compile as if it is bound.
        const prev = renderer.getRenderTarget();
        if (chain) renderer.setRenderTarget(chain.target);
        const compiling = [renderer.compileAsync(scene, camera), renderer.compileAsync(viewScene, camera)];
        renderer.setRenderTarget(prev);
        await Promise.all(compiling);
        // ...but it does not know the shadow depth materials, the outline's normal material or the post
        // passes. One real frame, with the viewmodel pass on, builds those.
        const wasOn = viewOn;
        setViewOn(true);
        renderer.shadowMap.needsUpdate = true; // the shadow depth materials are built by drawing the shadow map
        draw();
        setViewOn(wasOn);
        // a static shadow map is done now, with the whole city in it: from here on `cull` hides parts of it
        if (quality.shadows === "static") shadowDirty = false;
      } finally {
        for (const it of items) {
          it.object.removeFromParent();
          it.release?.();
        }
      }
    },
    render: (beforeDraw) => {
      const now = performance.now();
      renderer.info.reset();
      beforeDraw?.();
      if (chain) chain.grade.uniforms.time.value = now / 1000;
      if (shadowDirty || (shadowsLive && now - shadowAt >= RENDER.sun.shadowInterval * 1000)) {
        renderer.shadowMap.needsUpdate = true;
        shadowAt = now;
        shadowDirty = false;
      }
      draw();
    },
    dispose() {
      window.removeEventListener("resize", resize);
      chain?.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // free the memory now: a quality change makes a new context right after
      renderer.domElement.remove();
    },
  };
}
