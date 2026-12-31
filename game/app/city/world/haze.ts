import * as THREE from "three";
import { RENDER } from "../config/render";
import type { Quality } from "../config/quality";
import { groundAt } from "../core/ground";
import { mulberry32 } from "../core/math";
import type { LampHead, LedRun, NeonPoint } from "./neon";

// Light in the damp night air: a soft halo around every lamp head, and low mist on the street in the colour of the
// light next to it: lamps, shopfronts and the LED lines of the medians. Fake and cheap: flat cards turned to the camera
// in the vertex shader, all in one draw call. They only add light, so they need no sorting and never paint over an
// enemy. A card fades out close to the camera, so none fills the screen. Numbers in config/render.ts (RENDER.haze).

export type HazeCard = {
  x: number;
  y: number; // m: centre of a halo, foot of a mist card
  z: number;
  radius: number; // m
  color: THREE.Color; // linear, times the strength
  mist: boolean;
  light: Pick<NeonPoint & LampHead, "off" | "level"> | null; // goes dark with it
};

export type HazeLights = { lamps: readonly LampHead[]; neon: readonly NeonPoint[]; leds: readonly LedRun[] };

// The mist of a map where the lights would mix into a rainbow: one colour, with only a share of that of each light left.
// strength: times the one in RENDER.haze.
export type MistTone = { color: number; own: number; strength: number };

export function hazeCards({ lamps, neon, leds }: HazeLights, tone?: MistTone): HazeCard[] {
  const { lamp, mist } = RENDER.haze;
  const tint = (hex: number, strength: number) => new THREE.Color(hex).multiplyScalar(strength);
  const misty = (hex: number, strength: number) => (tone ? new THREE.Color(tone.color).lerp(new THREE.Color(hex), tone.own).multiplyScalar(strength * tone.strength) : tint(hex, strength));
  const fog = (at: { x: number; z: number }, color: THREE.Color, light: HazeCard["light"] = null): HazeCard =>
    ({ x: at.x, y: groundAt(at.x, at.z), z: at.z, radius: mist.radius, color, mist: true, light });
  return [
    ...lamps.map((l): HazeCard => ({ ...l, radius: lamp.radius, color: tint(lamp.color, lamp.strength), mist: false, light: l })),
    ...lamps.map((l) => fog(l, misty(lamp.color, mist.lampStrength), l)),
    // Neon gets no halo: these lights hang in front of the facade with nothing to see there, and a halo looked like a
    // floating ball. The ones at sign height are too far up to colour the mist.
    ...neon.filter((n) => n.y - groundAt(n.x, n.z) < mist.maxLightHeight).map((n) => fog(n, misty(n.color, mist.neonStrength), n)),
    ...leds.map((l) => fog(l, misty(l.color, mist.ledStrength))),
  ];
}

const NOISE = 64; // px

// Smooth noise that repeats without a seam.
function noiseTexture() {
  const rng = mulberry32(6151);
  const data = new Uint8Array(NOISE * NOISE * 4);
  const octaves = [4, 8, 16].map((cells) => ({ cells, grid: Array.from({ length: cells * cells }, () => rng()) }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < NOISE; y++) {
    for (let x = 0; x < NOISE; x++) {
      let sum = 0;
      octaves.forEach(({ cells, grid }, o) => {
        const u = (x / NOISE) * cells, v = (y / NOISE) * cells;
        const ix = Math.floor(u), iy = Math.floor(v);
        const g = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)];
        const fx = smooth(u - ix);
        const top = THREE.MathUtils.lerp(g(ix, iy), g(ix + 1, iy), fx);
        const low = THREE.MathUtils.lerp(g(ix, iy + 1), g(ix + 1, iy + 1), fx);
        sum += THREE.MathUtils.lerp(top, low, smooth(v - iy)) * [0.57, 0.29, 0.14][o];
      });
      data.fill(sum * 255, (y * NOISE + x) * 4, (y * NOISE + x) * 4 + 4);
    }
  }
  const tex = new THREE.DataTexture(data, NOISE, NOISE);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = /* glsl */ `
  attribute vec4 card; // position, radius
  attribute vec4 tone; // colour, 1 for mist
  uniform float mistHeight;
  uniform float range;
  uniform float strength;
  varying vec2 vUv;
  varying vec2 vDrift;
  varying vec4 vTone;
  #include <fog_pars_vertex>
  void main() {
    vUv = position.xy;
    vec3 toCam = cameraPosition - card.xyz;
    vec4 view;
    float seen = 1.0;
    if (tone.a > 0.5) {
      // stands upright on the street, turned to the camera around the vertical
      vec2 flatDir = normalize(toCam.xz + vec2(1e-4, 0.0));
      vec3 at = card.xyz + vec3(flatDir.y, 0.0, -flatDir.x) * position.x * card.w;
      at.y += (position.y * 0.5 + 0.5) * mistHeight;
      view = viewMatrix * vec4(at, 1.0);
      seen = 1.0 - smoothstep(0.3, 0.75, abs(normalize(toCam).y)); // an upright card is a thin line from above
      vDrift = vec2(position.x * card.w + card.x + card.z, at.y);
    } else {
      view = viewMatrix * vec4(card.xyz, 1.0);
      view.xy += position.xy * card.w;
      vDrift = vec2(0.0);
    }
    float dist = length(toCam);
    seen *= smoothstep(card.w * 0.5, card.w * 1.6, dist) * (1.0 - smoothstep(range * 0.6, range, dist));
    vTone = vec4(tone.rgb * seen * strength, tone.a);
    gl_Position = projectionMatrix * view;
    if (max(vTone.r, max(vTone.g, vTone.b)) < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // costs no pixels
    #ifdef USE_FOG
      vFogDepth = -view.z;
    #endif
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D noise;
  uniform float time;
  varying vec2 vUv;
  varying vec2 vDrift;
  varying vec4 vTone;
  #include <fog_pars_fragment>
  void main() {
    float a;
    if (vTone.a > 0.5) {
      float side = 1.0 - vUv.x * vUv.x;
      float up = vUv.y * 0.5 + 0.5;
      // two layers that slide past each other
      float n = texture2D(noise, vDrift * vec2(0.03, 0.09) + vec2(time * 0.006, 0.0)).r
              * texture2D(noise, vDrift * vec2(0.055, 0.13) + vec2(-time * 0.009, 0.4)).r;
      // soft at the ground too, in place of a hard line
      a = side * side * smoothstep(0.0, 0.25, up) * (1.0 - up) * (1.0 - up) * smoothstep(0.08, 0.45, n) * 2.0;
    } else {
      float d = max(1.0 - length(vUv), 0.0);
      a = d * d * (0.45 + 0.55 * d * d);
    }
    #ifdef USE_FOG
      a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth); // light that is added cannot turn into fog, so it fades
    #endif
    gl_FragColor = vec4(vTone.rgb * a, 1.0);
  }
`;

export type Haze = {
  mesh: THREE.Mesh;
  refresh: () => void; // after a change of NeonPoint.off or LampHead.level
  update: (t: number) => void;
  dispose: () => void;
};

export function createHaze(lights: HazeLights, quality: Quality, tone?: MistTone): Haze {
  const H = RENDER.haze;
  const cards = hazeCards(lights, tone);
  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("card", new THREE.InstancedBufferAttribute(new Float32Array(cards.flatMap((c) => [c.x, c.y, c.z, c.radius])), 4));
  const tones = new THREE.InstancedBufferAttribute(new Float32Array(cards.length * 4), 4);
  geo.setAttribute("tone", tones);
  geo.instanceCount = cards.length;
  const refresh = () => {
    cards.forEach((c, i) => {
      const on = c.light?.off ? 0 : (c.light?.level ?? 1);
      tones.setXYZW(i, c.color.r * on, c.color.g * on, c.color.b * on, c.mist ? 1 : 0);
    });
    tones.needsUpdate = true;
  };
  refresh();

  const direct = quality.post === "inline" || quality.post === "none";
  const map = noiseTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      noise: { value: map },
      time: { value: 0 },
      range: { value: quality.haze },
      strength: { value: direct ? H.directGain : 1 },
      mistHeight: { value: H.mist.height },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.raycast = () => {}; // light is not solid

  return {
    mesh,
    refresh,
    update(t) {
      mat.uniforms.time.value = t;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      quad.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
