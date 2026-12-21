import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { AV_HALF, AVENUE_HALF_LEN, CROSS_HALF, CROSS_LEN } from "../plan";
import { RENDER } from "../config/render";

// Wet-street puddles with real reflections. One planar mirror (three's Reflector) lies just above
// the asphalt and covers the whole road area. Its fragment shader draws the mirrored scene only
// where a world-space noise mask says "puddle" (and only on the road), with a soft ripple
// distortion and a fresnel term: stronger reflection at grazing angles. Elsewhere it is fully
// transparent, so the asphalt below shows. The mirror costs one extra scene render per frame.
// Numbers in config/render.ts (RENDER.puddles).

const PuddleShader = {
  name: "PuddleShader",
  uniforms: {
    color: { value: null as THREE.Color | null }, // set by Reflector: reflection tint
    tDiffuse: { value: null as THREE.Texture | null }, // set by Reflector: the mirrored scene
    textureMatrix: { value: null as THREE.Matrix4 | null }, // set by Reflector
    time: { value: 0 },
    avHalf: { value: AV_HALF },
    crossHalf: { value: CROSS_HALF },
    scale: { value: RENDER.puddles.scale },
    threshold: { value: RENDER.puddles.threshold },
    strength: { value: RENDER.puddles.strength },
    distortion: { value: RENDER.puddles.distortion },
    fadeStart: { value: RENDER.puddles.fadeStart },
    fadeEnd: { value: RENDER.puddles.fadeEnd },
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
    uniform float avHalf;
    uniform float crossHalf;
    uniform float scale;
    uniform float threshold;
    uniform float strength;
    uniform float distortion;
    uniform float fadeStart;
    uniform float fadeEnd;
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

    void main() {
      vec2 p = vWorld.xz;
      float n = fbm(p * scale);
      float puddle = smoothstep(threshold, threshold + 0.05, n);
      // Road only: the avenue band and the cross-street band, a little inside the kerbs.
      float road = max(
        1.0 - smoothstep(avHalf - 1.0, avHalf - 0.4, abs(p.y)),
        1.0 - smoothstep(crossHalf - 1.0, crossHalf - 0.4, abs(p.x))
      );
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      float fade = 1.0 - smoothstep(fadeStart, fadeEnd, dist);
      float a = puddle * road * fade * strength;
      if (a < 0.002) discard;

      // Slow ripples nudge the lookup into the mirror image.
      vec2 rip = vec2(noise(p * 5.0 + time * 0.5), noise(p * 5.0 + 17.0 - time * 0.4)) - 0.5;
      vec4 uv = vUv;
      uv.xy += rip * distortion * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;

      float cosT = clamp(toCam.y / dist, 0.0, 1.0);
      float fresnel = mix(0.4, 1.0, pow(1.0 - cosT, 3.0));
      gl_FragColor = vec4(refl * color * fresnel, a);
    }
  `,
};

export type Puddles = { mesh: Reflector; update: (t: number) => void; dispose: () => void };

export function createPuddles(): Puddles {
  const P = RENDER.puddles;
  const geo = new THREE.PlaneGeometry(AVENUE_HALF_LEN * 2, CROSS_LEN * 2);
  const mesh = new Reflector(geo, {
    color: P.tint,
    textureWidth: P.textureWidth,
    textureHeight: P.textureHeight,
    clipBias: 0.003,
    multisample: P.samples,
    shader: PuddleShader,
  });
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  mesh.renderOrder = -1; // before the additive lamp glows lying on the road
  mesh.raycast = () => {}; // not solid: bullets pass through to the asphalt
  const m = mesh.material as THREE.ShaderMaterial;
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true; // sits 1.5 cm above the asphalt: keep it from z-fighting at distance
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  return {
    mesh,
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
