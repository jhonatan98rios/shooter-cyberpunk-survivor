import * as THREE from "three";
import { mulberry32 } from "../core/math";
import type { WarmItem } from "../core/three-utils";

// Fake smoke, made to be cheap: a few big flat cards that always face the camera, with a cloud baked once into a
// small texture. One draw call, no lights, one texture read per pixel. When every card is in use, new ones are skipped.

export type SmokeCard = {
  at: THREE.Vector3;
  vel: THREE.Vector3; // m/s
  drag: number; // share of the speed lost per second
  size: readonly [number, number]; // m, radius at the start and at the end
  life: number; // s
  shade: number; // brightness, 1 is normal
  opacity?: number; // 0 to 1, full if missing
  heat?: number; // 0 to 1, how much it glows like fire at first
};

export type Smoke = {
  add: (card: SmokeCard) => void;
  update: (dt: number, camera: THREE.Camera) => void;
  clear: () => void;
  prewarm: () => WarmItem; // one card, for the renderer's warm-up
  dispose: () => void;
};

const TILE = 128; // px, the texture holds 2 x 2 different clouds

function cloudTexture() {
  const rng = mulberry32(4242);
  const side = TILE * 2;
  const grid = Array.from({ length: 64 * 64 }, () => rng());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const g = (a: number, b: number) => grid[(b & 63) * 64 + (a & 63)];
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(g(ix, iy), g(ix + 1, iy), fx),
      THREE.MathUtils.lerp(g(ix, iy + 1), g(ix + 1, iy + 1), fx),
      fy,
    );
  };
  const billow = (x: number, y: number) => {
    let sum = 0;
    for (let o = 0, amp = 0.5, f = 1; o < 3; o++, amp *= 0.5, f *= 2) sum += amp * (1 - Math.abs(noise(x * f, y * f) * 2 - 1));
    return sum;
  };
  const data = new Uint8Array(side * side * 4);
  for (let py = 0; py < side; py++) {
    for (let px = 0; px < side; px++) {
      const u = ((px % TILE) + 0.5) / TILE * 2 - 1;
      const v = ((py % TILE) + 0.5) / TILE * 2 - 1;
      const ox = Math.floor(px / TILE) * 17 + 5, oy = Math.floor(py / TILE) * 23 + 5;
      const height = (a: number, b: number) => billow(a * 1.8 + ox, b * 1.8 + oy) * 0.7 + Math.sqrt(Math.max(0, 1 - a * a - b * b)) * 0.7;
      const h = height(u, v);
      // light from above and a little from the left
      const light = (h - height(u - 0.05, v + 0.08)) * 1.1 + 0.6 + v * 0.24;
      const edge = 1 - Math.hypot(u, v) + (billow(u * 2.2 + ox, v * 2.2 + oy) - 0.55) * 0.55;
      const rim = THREE.MathUtils.smoothstep(1 - Math.hypot(u, v), 0, 0.12); // nothing touches the border of the tile
      const i = (py * side + px) * 4;
      data[i] = data[i + 1] = data[i + 2] = THREE.MathUtils.clamp(light, 0.15, 1) * 255;
      data[i + 3] = THREE.MathUtils.smoothstep(edge, 0.05, 0.5) * rim * 255;
    }
  }
  const tex = new THREE.DataTexture(data, side, side);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = /* glsl */ `
  attribute vec4 card; // position, radius
  attribute vec4 look; // shade, opacity, turn, heat
  attribute float tile;
  varying vec2 vUv;
  varying vec3 vLook;
  varying float vY;
  #include <fog_pars_vertex>
  void main() {
    vec2 corner = position.xy;
    float c = cos(look.z), s = sin(look.z);
    vec2 p = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * card.w;
    vec4 view = modelViewMatrix * vec4(card.xyz, 1.0);
    // Fades out close to the camera: nothing pops, and no card fills the whole screen.
    float near = smoothstep(card.w * 0.6, card.w * 1.6, -view.z);
    view.xy += p;
    vY = card.y + p.y * viewMatrix[1][1];
    gl_Position = projectionMatrix * view;
    // Tested as if nearer, so blocks do not cut through the middle of the card.
    vec4 front = projectionMatrix * vec4(view.xy, min(view.z + card.w * 0.7, -1.0), 1.0);
    gl_Position.z = front.z / front.w * gl_Position.w;
    if (near <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = (corner * 0.5 + 0.5 + vec2(mod(tile, 2.0), floor(tile * 0.5))) * 0.5;
    vLook = vec3(look.x, look.y * near, look.w);
    #ifdef USE_FOG
      vFogDepth = -view.z;
    #endif
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 tint;
  uniform vec3 fire;
  varying vec2 vUv;
  varying vec3 vLook;
  varying float vY;
  #include <fog_pars_fragment>
  void main() {
    vec4 cloud = texture2D(map, vUv);
    // Soft where it meets the ground, in place of a hard line.
    float alpha = cloud.a * vLook.y * smoothstep(-0.5, 2.0, vY);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(tint * cloud.r * vLook.x, fire * cloud.r * cloud.r, vLook.z), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// fog: the fog of the scene covers it too. tint: its colour, linear
export type SmokeOptions = { count: number; fog?: boolean; tint?: readonly [number, number, number] };

// How much of what is behind it the smoke hides, taken off the alpha of the outline pass (world/outline.ts): no ink on it.
const inkFragment = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec3 vLook;
  varying float vY;
  void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(map, vUv).a * vLook.y * smoothstep(-0.5, 2.0, vY));
  }
`;

export function createSmoke(world: THREE.Object3D, { count, fog = false, tint = [0.36, 0.335, 0.33] }: SmokeOptions): Smoke {
  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  const buffer = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  const card = buffer(4), look = buffer(4), tile = buffer(1);
  geo.setAttribute("card", card);
  geo.setAttribute("look", look);
  geo.setAttribute("tile", tile);
  geo.instanceCount = 0;

  const map = cloudTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: map }, tint: { value: new THREE.Color(...tint) }, fire: { value: new THREE.Color(3.6, 0.85, 0.12) } },
    transparent: true,
    depthWrite: false,
    fog,
  });
  const ink = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: inkFragment,
    uniforms: { map: { value: map } },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.ink = ink;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 10;
  world.add(mesh);

  type Live = SmokeCard & { age: number; turn: number; spin: number; tile: number; depth: number };
  const live: Live[] = [];
  let rng = mulberry32(99173);
  const ahead = new THREE.Vector3();

  return {
    add(c) {
      if (live.length >= count) return;
      live.push({ ...c, at: c.at.clone(), vel: c.vel.clone(), age: 0, turn: (rng() - 0.5) * 1.2, spin: (rng() - 0.5) * 0.25, tile: Math.floor(rng() * 4), depth: 0 });
    },
    update(dt, camera) {
      if (!live.length && !mesh.visible) return;
      camera.getWorldDirection(ahead);
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.age += dt;
        if (p.age >= p.life) {
          live.splice(i, 1);
          continue;
        }
        p.vel.multiplyScalar(Math.exp(-p.drag * dt));
        p.at.addScaledVector(p.vel, dt);
        p.turn += p.spin * dt;
        p.depth = p.at.dot(ahead);
      }
      live.sort((a, b) => b.depth - a.depth); // far ones first, or they blend wrong
      live.forEach((p, i) => {
        const k = p.age / p.life;
        const grown = 1 - (1 - k) ** 3; // bursts out, then slows down
        const opacity = Math.min(1, p.age / 0.12) * (1 - THREE.MathUtils.smoothstep(k, 0.45, 1));
        card.setXYZW(i, p.at.x, p.at.y, p.at.z, THREE.MathUtils.lerp(p.size[0], p.size[1], grown));
        look.setXYZW(i, p.shade, opacity * 0.95 * (p.opacity ?? 1), p.turn, (p.heat ?? 0) * Math.exp(-p.age * 7));
        tile.setX(i, p.tile);
      });
      geo.instanceCount = live.length;
      mesh.visible = live.length > 0;
      card.needsUpdate = look.needsUpdate = tile.needsUpdate = true;
    },
    prewarm() {
      const object = new THREE.Mesh(quad, mat);
      object.userData.ink = ink;
      return { object };
    },
    clear() {
      live.length = 0;
      geo.instanceCount = 0;
      mesh.visible = false;
      rng = mulberry32(99173); // the same cloud every run
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      quad.dispose();
      mat.dispose();
      ink.dispose();
      map.dispose();
    },
  };
}
