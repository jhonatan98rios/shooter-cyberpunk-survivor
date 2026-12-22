import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Quality } from "../config/quality";
import { RENDER } from "../config/render";
import type { WarmItem } from "../core/three-utils";
import { createGradePass } from "./grade";
import { OutlinePass } from "./outline";

// WebGL renderer plus the post-processing chain: world pass, optional viewmodel pass (the weapon,
// drawn over the world with the depth cleared), bloom, output. Resizes with the container.

export type Renderer = {
  renderer: THREE.WebGLRenderer;
  addViewmodel: (scene: THREE.Scene) => void; // call once; the pass starts disabled
  setViewmodel: (on: boolean) => void;
  // The sun shadow map is static (the sun never moves). Turn this on while something that casts a shadow
  // moves (the enemies): it is then redrawn every RENDER.sun.shadowInterval. Turning it on or off also
  // redraws once, so shadows of things that were removed disappear.
  setShadowsLive: (on: boolean) => void;
  // Builds every shader program the game will need (the scene as it is now, plus `items`, plus the
  // viewmodel scene) before the first real frame, so nothing compiles in the middle of a fight.
  warmup: (items: WarmItem[], viewScene: THREE.Scene) => Promise<void>;
  render: () => void;
  dispose: () => void;
};

export function createRenderer(container: HTMLElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, quality: Quality): Renderer {
  // No antialias on the canvas: everything is drawn into the composer's target (multisampled there) and the
  // last pass is a fullscreen quad, which has no edges. A multisampled canvas would only cost memory.
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatioMax));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // see setShadowsLive
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  container.appendChild(renderer.domElement);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality.msaaSamples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const outline = quality.outline ? new OutlinePass(scene, camera) : null;
  if (outline) composer.addPass(outline); // before the viewmodel pass: the weapon gets no ink
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), RENDER.bloom.strength, RENDER.bloom.radius, RENDER.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = createGradePass();
  composer.addPass(grade);
  let viewPass: RenderPass | null = null;
  let shadowsLive = false;
  let shadowDirty = true;
  let shadowAt = 0;

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    composer.setSize(w, h);
  };
  resize();
  window.addEventListener("resize", resize);

  return {
    renderer,
    addViewmodel(viewScene) {
      viewPass = new RenderPass(viewScene, camera);
      viewPass.clear = false;
      viewPass.clearDepth = true; // the weapon never sinks into walls
      viewPass.enabled = false;
      composer.insertPass(viewPass, outline ? 2 : 1); // after the world and its ink, before bloom
    },
    setViewmodel(on) {
      if (viewPass) viewPass.enabled = on;
    },
    setShadowsLive(on) {
      shadowsLive = on;
      shadowDirty = true;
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
        // composer's target does not. Everything is drawn into the target, so compile as if it is bound.
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        const compiling = [renderer.compileAsync(scene, camera), renderer.compileAsync(viewScene, camera)];
        renderer.setRenderTarget(prev);
        await Promise.all(compiling);
        // ...but it does not know the shadow depth materials, the outline's normal material or the post
        // passes. One real frame, with the viewmodel pass on, builds those.
        const wasOn = viewPass?.enabled ?? false;
        if (viewPass) viewPass.enabled = true;
        renderer.shadowMap.needsUpdate = true; // the shadow depth materials are built by drawing the shadow map
        composer.render();
        if (viewPass) viewPass.enabled = wasOn;
      } finally {
        for (const it of items) {
          it.object.removeFromParent();
          it.release?.();
        }
      }
    },
    render: () => {
      const now = performance.now();
      grade.uniforms.time.value = now / 1000;
      if (shadowDirty || (shadowsLive && now - shadowAt >= RENDER.sun.shadowInterval * 1000)) {
        renderer.shadowMap.needsUpdate = true;
        shadowAt = now;
        shadowDirty = false;
      }
      composer.render();
    },
    dispose() {
      window.removeEventListener("resize", resize);
      bloom.dispose();
      grade.dispose();
      outline?.dispose();
      composer.dispose();
      target.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
