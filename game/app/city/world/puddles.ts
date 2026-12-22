import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { AV2_Z, AV_HALF, AVENUES, AVENUE_HALF_LEN, CONNECTOR_X, CROSS_HALF, CROSS_LEN, NORTH_STUB_X } from "../plan";
import { RENDER } from "../config/render";

// Wet-street puddles with real reflections. One planar mirror (three's Reflector) lies just above
// the asphalt and covers the whole road area. Its fragment shader draws the mirrored scene only
// where a world-space noise mask says "puddle" (and only on the road), with a soft ripple
// distortion and a fresnel term: stronger reflection at grazing angles. Elsewhere it is fully
// transparent, so the asphalt below shows. The mirror costs one extra scene render per frame.
// The medium and high quality tiers use the same shader without the mirror: puddles with a neon sheen (FAKE). There
// the noise comes from a small repeating texture: computed per pixel it was a large part of a phone's frame.
// Numbers in config/render.ts (RENDER.puddles).

const PuddleShader = {
  name: "PuddleShader",
  uniforms: {
    color: { value: null as THREE.Color | null }, // set by Reflector: reflection tint
    tDiffuse: { value: null as THREE.Texture | null }, // set by Reflector: the mirrored scene
    textureMatrix: { value: null as THREE.Matrix4 | null }, // set by Reflector
    time: { value: 0 },
    avHalf: { value: AV_HALF },
    avZ: { value: AVENUES.map((a) => a.z) }, // avenue centres (z)
    crossX: { value: [...CONNECTOR_X, NORTH_STUB_X] }, // connector centres (x); the stub shares x with a connector
    crossZ0: { value: -CROSS_LEN }, // connector band applies between these z
    crossZ1: { value: AV2_Z },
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
    uniform float avZ[2];
    uniform float crossX[4];
    uniform float crossZ0;
    uniform float crossZ1;
    uniform float crossHalf;
    uniform float scale;
    uniform float threshold;
    uniform float strength;
    uniform float distortion;
    uniform float fadeStart;
    uniform float fadeEnd;
    varying vec4 vUv;
    varying vec3 vWorld;

    #ifdef FAKE
    uniform sampler2D noiseMap; // r: puddle mask, g: colour patches, b: shimmer (puddleNoise)
    #else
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
    #endif

    void main() {
      vec2 p = vWorld.xz;
      #ifdef FAKE
      vec3 pattern = texture2D(noiseMap, p / NOISE_TILE).rgb;
      float puddle = pattern.r;
      #else
      float puddle = smoothstep(threshold, threshold + 0.05, fbm(p * scale));
      #endif
      // Road only: the avenue band and the cross-street band, a little inside the kerbs.
      float road = 0.0;
      for (int i = 0; i < 2; i++) {
        road = max(road, 1.0 - smoothstep(avHalf - 1.0, avHalf - 0.4, abs(p.y - avZ[i])));
      }
      float inCross = step(crossZ0, p.y) * step(p.y, crossZ1);
      for (int i = 0; i < 4; i++) {
        road = max(road, inCross * (1.0 - smoothstep(crossHalf - 1.0, crossHalf - 0.4, abs(p.x - crossX[i]))));
      }
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      float fade = 1.0 - smoothstep(fadeStart, fadeEnd, dist);
      float a = puddle * road * fade * strength;
      if (a < 0.002) discard;

      #ifdef FAKE
      // No mirror: soft pink and cyan patches, as if neon signs were reflected.
      vec3 refl = mix(vec3(0.55, 0.06, 0.3), vec3(0.05, 0.35, 0.5), smoothstep(0.35, 0.65, pattern.g));
      refl *= 0.12 + 0.55 * texture2D(noiseMap, (p * vec2(0.6, 2.0) + time * 0.15) / SHIMMER_CELLS).b;
      #else
      // Slow ripples nudge the lookup into the mirror image.
      vec2 rip = vec2(noise(p * 5.0 + time * 0.5), noise(p * 5.0 + 17.0 - time * 0.4)) - 0.5;
      vec4 uv = vUv;
      uv.xy += rip * distortion * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      #endif

      float cosT = clamp(toCam.y / dist, 0.0, 1.0);
      float fresnel = mix(0.4, 1.0, pow(1.0 - cosT, 3.0));
      gl_FragColor = vec4(refl * color * fresnel, a);
      // these two do nothing when a post-processing chain does the work later
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export type Puddles = {
  mesh: THREE.Mesh;
  update: (t: number) => void;
  // Draws the mirror image. Call it before the frame's main render, after the lots are culled.
  drawMirror: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
  dispose: () => void;
};

const NOISE_CELLS = 8; // noise cells of the first octave across the texture
const NOISE_TILE = NOISE_CELLS / RENDER.puddles.scale; // m of street the texture covers before it repeats
const COLOUR_CELLS = 14;
const SHIMMER_CELLS = 32;

// The three patterns of the fake puddles, size x size RGBA texels, repeating without a seam.
export function puddleNoise(size: number): Uint8Array<ArrayBuffer> {
  const hash = (x: number, y: number, seed: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // value noise with `cells` cells across the texture; the lattice wraps around
  const noise = (u: number, v: number, cells: number, seed: number) => {
    const x = u * cells;
    const y = v * cells;
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [THREE.MathUtils.smoothstep(x - ix, 0, 1), THREE.MathUtils.smoothstep(y - iy, 0, 1)];
    const at = (dx: number, dy: number) => hash((ix + dx) % cells, (iy + dy) % cells, seed);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(0, 0), at(1, 0), fx), THREE.MathUtils.lerp(at(0, 1), at(1, 1), fx), fy);
  };
  const { threshold } = RENDER.puddles;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      let n = 0;
      for (let o = 0; o < 4; o++) n += 0.5 ** (o + 1) * noise(u, v, NOISE_CELLS * 2 ** o, o);
      const i = (y * size + x) * 4;
      data[i] = 255 * THREE.MathUtils.smoothstep(n, threshold, threshold + 0.05);
      data[i + 1] = 255 * noise(u, v, COLOUR_CELLS, 5);
      data[i + 2] = 255 * noise(u, v, SHIMMER_CELLS, 6);
      data[i + 3] = 255;
    }
  }
  return data;
}

function noiseTexture(): THREE.DataTexture {
  const size = 512;
  const t = new THREE.DataTexture(puddleNoise(size), size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4; // seen at a flat angle
  t.needsUpdate = true;
  return t;
}

function fakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "PuddleShaderFake",
    defines: { FAKE: "", NOISE_TILE: NOISE_TILE.toFixed(1), SHIMMER_CELLS: SHIMMER_CELLS.toFixed(1) },
    uniforms: { ...THREE.UniformsUtils.clone(PuddleShader.uniforms), color: { value: new THREE.Color(RENDER.puddles.tint) }, textureMatrix: { value: new THREE.Matrix4() }, noiseMap: { value: noiseTexture() } },
    vertexShader: PuddleShader.vertexShader,
    fragmentShader: PuddleShader.fragmentShader,
  });
}

// Plane extent in z: the north stub end to A2's south kerb.
const Z0 = -CROSS_LEN;
const Z1 = AV2_Z + AV_HALF;

export function createPuddles(kind: "mirror" | "fake"): Puddles {
  const P = RENDER.puddles;
  const geo = new THREE.PlaneGeometry(AVENUE_HALF_LEN * 2, Z1 - Z0);
  const reflector =
    kind === "mirror"
      ? new Reflector(geo, {
          color: P.tint,
          textureWidth: P.textureWidth,
          textureHeight: P.textureHeight,
          clipBias: 0.003,
          multisample: P.samples,
          shader: PuddleShader,
        })
      : null;
  const mesh = reflector ?? new THREE.Mesh(geo, fakeMaterial());
  // The Reflector draws its image from onBeforeRender, in the middle of the main render. three.js then keeps a
  // second set of light state for the nested render, and every lit material looks changed twice per frame: its
  // shader parameters were rebuilt each time, a fifth of the frame's CPU time. So it is drawn up front.
  const draw = mesh.onBeforeRender;
  mesh.onBeforeRender = () => {};
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.015, (Z0 + Z1) / 2); // after the rotation the plane lies in x/z, centred between the stub end and A2's far kerb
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
    drawMirror(renderer, scene, camera) {
      if (!reflector) return;
      mesh.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      draw.call(mesh, renderer, scene, camera, geo, m, null as unknown as THREE.Group);
    },
    update(t) {
      m.uniforms.time.value = t;
    },
    dispose() {
      mesh.removeFromParent();
      if (reflector) reflector.dispose();
      else {
        m.uniforms.noiseMap.value.dispose();
        m.dispose();
      }
      geo.dispose();
    },
  };
}
