import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RENDER } from "../config/render";
import { createGradePass } from "./grade";
import { OutlinePass } from "./outline";

// WebGL renderer plus the post-processing chain: world pass, optional viewmodel pass (the weapon,
// drawn over the world with the depth cleared), bloom, output. Resizes with the container.

export type Renderer = {
  renderer: THREE.WebGLRenderer;
  addViewmodel: (scene: THREE.Scene) => void; // call once; the pass starts disabled
  setViewmodel: (on: boolean) => void;
  render: () => void;
  dispose: () => void;
};

export function createRenderer(container: HTMLElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera): Renderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, RENDER.pixelRatioMax));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  container.appendChild(renderer.domElement);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: RENDER.msaaSamples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const outline = RENDER.outline.enabled ? new OutlinePass(scene, camera) : null;
  if (outline) composer.addPass(outline); // before the viewmodel pass: the weapon gets no ink
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), RENDER.bloom.strength, RENDER.bloom.radius, RENDER.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = createGradePass();
  composer.addPass(grade);
  let viewPass: RenderPass | null = null;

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
    render: () => {
      grade.uniforms.time.value = performance.now() / 1000;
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
