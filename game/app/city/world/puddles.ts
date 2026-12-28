import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RENDER } from "../config/render";
import type { Rect } from "../core/collision";

// Wet-street puddles with real reflections. One planar mirror (three's Reflector) lies just above
// the asphalt and covers the whole road area. Its fragment shader draws the mirrored scene only
// where a world-space noise mask says "puddle" (and only on the road), with a soft ripple
// distortion and a fresnel term: stronger reflection at grazing angles. Elsewhere it is fully
// transparent, so the asphalt below shows. The mirror costs one extra scene render per frame.
// Only the max quality tier has puddles: without the mirror they look fake and still cost a transparent layer.
// Numbers in config/render.ts (RENDER.puddles).

// Where the asphalt of a map is, for the shader.
export type RoadMask = {
  area: Rect; // the mirror covers it
  uniforms: Record<string, THREE.IUniform>;
  declare: string; // GLSL that declares them
  mask: string; // GLSL inside main(): from `vec2 p` (world x and z) it makes `float road`, 1 on the asphalt and 0 off it
};

const puddleShader = (roads: RoadMask) => ({
  name: "PuddleShader",
  uniforms: {
    color: { value: null as THREE.Color | null }, // set by Reflector: reflection tint
    tDiffuse: { value: null as THREE.Texture | null }, // set by Reflector: the mirrored scene
    textureMatrix: { value: null as THREE.Matrix4 | null }, // set by Reflector
    time: { value: 0 },
    ...roads.uniforms,
    scale: { value: RENDER.puddles.scale },
    threshold: { value: RENDER.puddles.threshold },
    strength: { value: RENDER.puddles.strength },
    distortion: { value: RENDER.puddles.distortion },
    fadeStart: { value: RENDER.puddles.fadeStart },
    fadeEnd: { value: RENDER.puddles.fadeEnd },
    ringFade: { value: RENDER.rain.rings.fade },
    ringTilt: { value: RENDER.rain.rings.tilt },
    ringColor: { value: new THREE.Color(RENDER.rain.color).multiplyScalar(RENDER.rain.rings.strength) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float time;
${roads.declare}
    uniform float scale;
    uniform float threshold;
    uniform float strength;
    uniform float distortion;
    uniform float fadeStart;
    uniform float fadeEnd;
    uniform float ringFade;
    uniform float ringTilt;
    uniform vec3 ringColor;
    varying vec4 vUv;
    varying vec3 vWorld;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = p * 2.03 + 11.7;
        a *= 0.5;
      }
      return v;
    }

    #ifdef RAIN
    // Rings of falling drops: every cell of a grid has one at a time, at a new place each time.
    // xy: how the water tilts, z: height of the ring there.
    vec3 rings(vec2 p, float cell, float rate) {
      vec2 id = floor(p / cell);
      float turn = time * rate + hash(id);
      float k = fract(turn);
      vec2 mid = vec2(hash(id + floor(turn) * 0.37), hash(id + floor(turn) * 0.73 + 9.0)) * 0.4 + 0.3;
      vec2 d = (fract(p / cell) - mid) * cell;
      float r = length(d);
      float w = cell * 0.045;
      float ring = 1.0 - smoothstep(w * 0.4, w, abs(r - k * cell * 0.3));
      ring *= (1.0 - k) * (1.0 - k);
      return vec3(d / max(r, 0.001) * ring, ring);
    }
    #endif

    void main() {
      vec2 p = vWorld.xz;
      float puddle = smoothstep(threshold, threshold + 0.05, fbm(p * scale));
${roads.mask}
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      float fade = 1.0 - smoothstep(fadeStart, fadeEnd, dist);
      float a = puddle * road * fade * strength;
      if (a < 0.002) discard;

      // Slow ripples nudge the lookup into the mirror image.
      vec2 rip = vec2(noise(p * 5.0 + time * 0.5), noise(p * 5.0 + 17.0 - time * 0.4)) - 0.5;
      vec4 uv = vUv;
      #ifdef RAIN
        vec3 drops = rings(p, 0.45, 1.7) + rings(p + 0.21, 0.7, 1.3);
        drops *= 1.0 - smoothstep(ringFade * 0.4, ringFade, dist); // too small to draw further away
        rip += drops.xy * ringTilt;
      #endif
      uv.xy += rip * distortion * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;

      float cosT = clamp(toCam.y / dist, 0.0, 1.0);
      float fresnel = mix(0.4, 1.0, pow(1.0 - cosT, 3.0));
      vec3 water = refl * color * fresnel;
      #ifdef RAIN
        water += (water * 1.5 + ringColor) * drops.z;
      #endif
      gl_FragColor = vec4(water, a);
      // these two do nothing when a post-processing chain does the work later
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});

export type Puddles = {
  mesh: THREE.Mesh;
  update: (t: number) => void;
  // Draws the mirror image. Call it before the frame's main render, after the lots are culled.
  drawMirror: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
  dispose: () => void;
};

// rain: drops draw rings in the water
export function createPuddles(roads: RoadMask, rain: boolean): Puddles {
  const P = RENDER.puddles;
  const { x0, x1, z0, z1 } = roads.area;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  const mesh = new Reflector(geo, {
    color: P.tint,
    textureWidth: P.textureWidth,
    textureHeight: P.textureHeight,
    clipBias: 0.003,
    multisample: P.samples,
    shader: puddleShader(roads),
  });
  // The Reflector draws its image from onBeforeRender, in the middle of the main render. three.js then keeps a
  // second set of light state for the nested render, and every lit material looks changed twice per frame: its
  // shader parameters were rebuilt each time, a fifth of the frame's CPU time. So it is drawn up front.
  const draw = mesh.onBeforeRender;
  mesh.onBeforeRender = () => {};
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2); // after the rotation the plane lies in x/z
  mesh.renderOrder = -1; // before the additive lamp glows lying on the road
  mesh.raycast = () => {}; // not solid: bullets pass through to the asphalt
  const m = mesh.material as THREE.ShaderMaterial;
  if (rain) m.defines.RAIN = "";
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true; // sits 1.5 cm above the asphalt: keep it from z-fighting at distance
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  return {
    mesh,
    drawMirror(renderer, scene, camera) {
      mesh.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      draw.call(mesh, renderer, scene, camera, geo, m, null as unknown as THREE.Group);
    },
    update(t) {
      m.uniforms.time.value = t;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geo.dispose();
    },
  };
}
