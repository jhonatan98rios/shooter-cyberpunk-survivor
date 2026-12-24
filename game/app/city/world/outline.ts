import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { RENDER } from "../config/render";

// Ink outline pass. Renders the world once more with a normal material into a small side target
// (colour = view-space normal, depth texture = depth), then draws a fullscreen quad over the
// composer buffer that MULTIPLIES the colour by an ink tint wherever depth or normals jump.
// Multiply blending means the pass never reads the composer colour, so it needs no buffer swap.
// Depth edges use the Laplacian of 1/z, which is zero on any flat surface (no false lines on the
// ground at grazing angles) and large at silhouettes. Lines fade with distance.
// Numbers in config/render.ts (RENDER.outline).

const OutlineShader = {
  uniforms: {
    tNormal: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1000 },
    ink: { value: new THREE.Color(RENDER.outline.color) },
    strength: { value: RENDER.outline.strength },
    thickness: { value: RENDER.outline.thickness },
    depthThreshold: { value: RENDER.outline.depthThreshold },
    normalThreshold: { value: RENDER.outline.normalThreshold },
    fadeStart: { value: RENDER.outline.fadeStart },
    fadeEnd: { value: RENDER.outline.fadeEnd },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tNormal;
    uniform sampler2D tDepth;
    uniform vec2 resolution;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec3 ink;
    uniform float strength;
    uniform float thickness;
    uniform float depthThreshold;
    uniform float normalThreshold;
    uniform float fadeStart;
    uniform float fadeEnd;
    varying vec2 vUv;

    // Linear view distance from a depth-buffer value.
    float viewZ(float d) {
      return cameraNear * cameraFar / (cameraFar - d * (cameraFar - cameraNear));
    }
    float invZ(vec2 uv) {
      return 1.0 / viewZ(texture2D(tDepth, uv).r);
    }
    vec3 nrm(vec2 uv) {
      return texture2D(tNormal, uv).xyz * 2.0 - 1.0;
    }

    void main() {
      vec2 px = thickness / resolution;
      float w = invZ(vUv);
      float wl = invZ(vUv - vec2(px.x, 0.0));
      float wr = invZ(vUv + vec2(px.x, 0.0));
      float wd = invZ(vUv - vec2(0.0, px.y));
      float wu = invZ(vUv + vec2(0.0, px.y));

      // Depth edge: second difference of 1/z, relative to 1/z.
      float lap = abs(wl + wr - 2.0 * w) + abs(wd + wu - 2.0 * w);
      float depthEdge = smoothstep(depthThreshold, depthThreshold * 2.0, lap / w);

      // Normal edge: how much the neighbours' normals turn away from this one.
      vec3 n = nrm(vUv);
      float nd = (1.0 - dot(n, nrm(vUv - vec2(px.x, 0.0))))
               + (1.0 - dot(n, nrm(vUv + vec2(px.x, 0.0))))
               + (1.0 - dot(n, nrm(vUv - vec2(0.0, px.y))))
               + (1.0 - dot(n, nrm(vUv + vec2(0.0, px.y))));
      float normalEdge = smoothstep(normalThreshold, normalThreshold * 2.0, nd);

      float dist = 1.0 / w;
      float fade = 1.0 - smoothstep(fadeStart, fadeEnd, dist);
      float edge = max(depthEdge, normalEdge) * fade * strength;
      // Sky (depth 1) never gets a line of its own.
      edge *= step(dist, cameraFar * 0.9);

      edge *= texture2D(tNormal, vUv).a; // 1, less behind smoke

      gl_FragColor = vec4(mix(vec3(1.0), ink, edge), 1.0);
    }
  `,
};

export class OutlinePass extends Pass {
  private target: THREE.WebGLRenderTarget;
  private normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  private material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    super();
    this.needsSwap = false; // draws onto the read buffer by multiplying, never reads it
    this.target = new THREE.WebGLRenderTarget(1, 1);
    this.target.depthTexture = new THREE.DepthTexture(1, 1);
    this.target.texture.minFilter = THREE.NearestFilter;
    this.target.texture.magFilter = THREE.NearestFilter;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(OutlineShader.uniforms),
      vertexShader: OutlineShader.vertexShader,
      fragmentShader: OutlineShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    // THREE.Color converts the hex to linear, which is what this pass (pre-tone-mapping) needs.
    this.material.uniforms.tNormal.value = this.target.texture;
    this.material.uniforms.tDepth.value = this.target.depthTexture;
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(width: number, height: number) {
    this.target.setSize(width, height);
    this.material.uniforms.resolution.value.set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { scene, camera } = this;
    const u = this.material.uniforms;
    u.cameraNear.value = camera.near;
    u.cameraFar.value = camera.far;

    // Normal + depth pre-pass. Keep the renderer state as we found it.
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClearAlpha = renderer.getClearAlpha();
    const prevClearColor = renderer.getClearColor(new THREE.Color());
    const { background, overrideMaterial } = scene;
    // Transparent meshes (light cones, glass, tracers) would write as solid and get outlined: hide them.
    const hidden: THREE.Object3D[] = [];
    scene.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m || !(o as THREE.Mesh).isMesh) return;
      if (Array.isArray(m) ? m.every((x) => x.transparent) : m.transparent) hidden.push(o);
    });
    for (const o of hidden) o.visible = false;
    scene.background = null;
    scene.overrideMaterial = this.normalMaterial;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setClearColor(0x8080ff, 1); // flat normal facing the camera
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    for (const o of hidden) o.visible = true;
    // Smoke takes the ink off what it hides: it lowers the alpha of the normals.
    renderer.autoClear = false;
    for (const o of hidden) {
      const ink = o.userData.ink as THREE.Material | undefined;
      if (!ink) continue;
      const mesh = o as THREE.Mesh;
      const own = mesh.material;
      mesh.material = ink;
      renderer.render(mesh, camera);
      mesh.material = own;
    }
    scene.background = background;
    scene.overrideMaterial = overrideMaterial;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setClearColor(prevClearColor, prevClearAlpha);

    // Ink over the composer buffer: no clear, multiply blend.
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.quad.render(renderer);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.normalMaterial.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
