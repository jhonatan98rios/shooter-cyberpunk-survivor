import * as THREE from "three";
import { RENDER } from "../config/render";
import { mulberry32 } from "../core/math";
import { KERB_H } from "../config/world";
import type { CityMap } from "../maps/types";

// Rain, on every quality tier but the lowest. Sharp thin streaks in the ink-and-flat-colour style of
// the game: a box of them travels with the camera and wraps around it, moved in the vertex shader, one draw call.
// Lamps and neon close by colour the drops. It only looks wet: it never hurts and never blocks anything.
// Numbers in config/render.ts (RENDER.rain).

export type RainLight = THREE.SpotLight | THREE.PointLight;

export type Rain = {
  group: THREE.Group; // hide it while the puddle mirror is drawn: rings in the water stand for the reflection
  update: (dt: number, eye: THREE.Vector3) => void;
  dispose: () => void;
};

// Light that falls on a drop at `at`, from the real lights that follow the player (neon.ts).
const lightChunk = /* glsl */ `
  uniform vec3 base;
  uniform vec3 lightAt[LIGHTS];
  uniform vec3 lightColor[LIGHTS];
  uniform float lightReach;
  vec3 lit(vec3 at) {
    vec3 sum = base;
    for (int i = 0; i < LIGHTS; i++) {
      vec3 d = (lightAt[i] - at) / lightReach;
      sum += lightColor[i] / (1.0 + dot(d, d) * dot(d, d));
    }
    return sum;
  }
`;

const streakVertex = /* glsl */ `
  attribute vec4 seed; // place in the box 0..1, and how bright
  uniform vec3 eye;
  uniform vec3 box;
  uniform vec3 fallen; // m, how far the rain has come down by now, within one box
  uniform vec3 fall; // direction
  uniform float lengthM;
  uniform float width;
  uniform float pixel; // size of a pixel at 1 m
  varying vec3 vColor;
  varying float vAlong;
  ${lightChunk}
  #include <fog_pars_vertex>
  void main() {
    vec3 at = mod(seed.xyz * box + fallen - eye, box) - box * 0.5 + eye;
    vec3 toCam = cameraPosition - at;
    float dist = length(toCam);
    // never thinner than a pixel, or it flickers: a thinner one gets fainter instead
    float wide = max(width, dist * pixel);
    float seen = width / wide;
    vec3 off = abs(at - eye) / (box * 0.5);
    seen *= smoothstep(1.0, 4.0, dist) * (1.0 - smoothstep(0.75, 1.0, max(off.x, off.z)));
    vColor = lit(at) * seen * seed.w;
    vAlong = position.y + 0.5;
    vec3 side = normalize(cross(fall, toCam));
    vec4 view = viewMatrix * vec4(at + side * position.x * wide - fall * position.y * lengthM, 1.0);
    gl_Position = projectionMatrix * view;
    #ifdef USE_FOG
      vFogDepth = -view.z;
    #endif
  }
`;

// Shared by everything that only adds light: it cannot turn into fog, so it fades. Then the colours of the picture, on
// the tiers that draw straight to the screen; the others do that in a pass of their own, and these lines do nothing.
const finish = /* glsl */ `
  #ifdef USE_FOG
    gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const streakFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlong;
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4(vColor * (1.0 - vAlong), 1.0); // brightest at the drop, the tail runs out
    ${finish}
  }
`;

// Three little drops that jump up from where one hit the ground.
const splashVertex = /* glsl */ `
  attribute vec4 spot; // where, and how far through its life 0..1
  uniform vec2 size;
  varying vec3 vColor;
  varying vec2 vAt;
  varying float vK;
  ${lightChunk}
  #include <fog_pars_vertex>
  void main() {
    vAt = vec2(position.x * 2.0, position.y + 0.5);
    vK = spot.w;
    vColor = lit(spot.xyz) * smoothstep(0.8, 2.0, distance(cameraPosition, spot.xyz));
    vec4 view = viewMatrix * vec4(spot.xyz + vec3(0.0, vAt.y * size.y, 0.0), 1.0);
    view.x += position.x * size.x;
    gl_Position = projectionMatrix * view;
    #ifdef USE_FOG
      vFogDepth = -view.z;
    #endif
  }
`;

const splashFragment = /* glsl */ `
  uniform vec2 size;
  varying vec3 vColor;
  varying vec2 vAt;
  varying float vK;
  #include <fog_pars_fragment>
  void main() {
    float up = 4.0 * vK * (1.0 - vK);
    float drop = 1.0;
    for (int i = -1; i <= 1; i++) {
      vec2 mid = vec2(float(i) * 0.75 * vK, 0.12 + up * (i == 0 ? 0.75 : 0.45));
      drop = min(drop, length((vAt - mid) * vec2(0.5 * size.x / size.y, 1.0)));
    }
    if (drop > 0.12 * (1.2 - vK)) discard;
    gl_FragColor = vec4(vColor, 1.0);
    ${finish}
  }
`;

// R: rain or sand. streaks: Quality.rain. lines: of the picture, top to bottom
export function createRain(camera: THREE.PerspectiveCamera, { onKerb }: Pick<CityMap, "onKerb">, lights: readonly RainLight[], streaks: number, lines: () => number, R: typeof RENDER.rain | typeof RENDER.sand = RENDER.rain): Rain {
  const rng = mulberry32(3307);
  const group = new THREE.Group();
  const quad = new THREE.PlaneGeometry(1, 1);
  const count = Math.max(lights.length, 1);
  const shared = {
    base: { value: new THREE.Color(R.color).multiplyScalar(R.strength) },
    lightAt: { value: Array.from({ length: count }, () => new THREE.Vector3()) },
    lightColor: { value: Array.from({ length: count }, () => new THREE.Color(0)) },
    lightReach: { value: R.lightReach },
  };
  const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { LIGHTS: count },
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, ...uniforms },
      transparent: true, // also keeps the ink outline away (world/outline.ts)
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      fog: true,
    });
  const instances = (attribute: string, data: Float32Array) => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    geo.setAttribute(attribute, new THREE.InstancedBufferAttribute(data, 4));
    geo.instanceCount = data.length / 4;
    return geo;
  };
  const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.raycast = () => {}; // bullets pass through
    mesh.renderOrder = 5;
    group.add(mesh);
  };

  const velocity = new THREE.Vector3(...R.velocity);
  const box = new THREE.Vector3(...R.box);
  const fallen = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const seeds = new Float32Array(streaks * 4).map((_, i) => (i % 4 === 3 ? 0.4 + rng() * 0.6 : rng()));
  const streakGeo = instances("seed", seeds);
  const streakMat = material(streakVertex, streakFragment, {
    eye: { value: eye },
    box: { value: box },
    fallen: { value: fallen },
    fall: { value: velocity.clone().normalize() },
    lengthM: { value: R.length },
    width: { value: R.width },
    pixel: { value: 0.001 },
  });
  addMesh(streakGeo, streakMat);

  // Splashes keep their place on the ground, so they are placed one by one here. The street is flat apart from the
  // kerbs; on lots, cars and roofs they are hidden inside or missing.
  const S = R.splashes;
  const spots = new Float32Array(Math.round(streaks * S.perStreak) * 4).map((_, i) => (i % 4 === 3 ? rng() : 0));
  const splashGeo = instances("spot", spots);
  const spotAttribute = (splashGeo.getAttribute("spot") as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const splashMat = material(splashVertex, splashFragment, { size: { value: new THREE.Vector2(...S.size) } });
  addMesh(splashGeo, splashMat);
  for (let i = 0; i < spots.length; i += 4) spots[i + 1] = -10; // under the street until its first turn
  const splash = (dt: number, at: THREE.Vector3) => {
    for (let i = 0; i < spots.length; i += 4) {
      spots[i + 3] += dt / S.life;
      if (spots[i + 3] < 1) continue;
      spots[i + 3] %= 1;
      const angle = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * S.radius;
      spots[i] = at.x + Math.cos(angle) * r;
      spots[i + 2] = at.z + Math.sin(angle) * r;
      spots[i + 1] = onKerb(spots[i], spots[i + 2]) ? KERB_H : 0;
    }
    spotAttribute.needsUpdate = true;
  };

  return {
    group,
    update(dt, at) {
      splash(dt, at);
      eye.copy(at);
      eye.y += R.lift;
      fallen.addScaledVector(velocity, dt);
      for (const k of ["x", "y", "z"] as const) fallen[k] %= box[k]; // stays small: the shader has few digits
      streakMat.uniforms.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, lines());
      lights.forEach((l, i) => {
        shared.lightAt.value[i].copy(l.position);
        shared.lightColor.value[i].copy(l.color).multiplyScalar(l.intensity > 0 ? R.lightStrength : 0);
      });
    },
    dispose() {
      group.removeFromParent();
      quad.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      splashGeo.dispose();
      splashMat.dispose();
    },
  };
}
