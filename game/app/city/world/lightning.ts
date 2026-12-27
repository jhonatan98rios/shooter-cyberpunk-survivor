import * as THREE from "three";
import { RENDER } from "../config/render";
import { mulberry32 } from "../core/math";
import type { Flash } from "./storm";

// Lightning inside the clouds: for a moment a patch of the black sky lights up from behind, and the clouds in front of
// it show as black shapes with a bright rim. No bolt. Flat like the smoke (fx/smoke.ts): one card far away, with clouds
// baked once into a small texture, drawn only while it glows. It only adds light to the sky: buildings stand in front
// of it, nothing in the city gets brighter, and the puddle mirror shows it by itself.

const TILE = 512; // px

// Heaped clouds that repeat without a seam: how thick they are.
function cloudTexture() {
  const rng = mulberry32(8713);
  const octaves = [4, 8, 16, 32, 64].map((cells, o) => ({ cells, weight: 0.5 ** o, grid: Float32Array.from({ length: cells * cells }, () => rng()) }));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const sums = new Float32Array(TILE * TILE);
  for (const { cells, weight, grid } of octaves) {
    for (let y = 0; y < TILE; y++) {
      const v = (y / TILE) * cells, iy = Math.floor(v), fy = smooth(v - iy);
      const low = iy * cells, high = ((iy + 1) % cells) * cells;
      for (let x = 0; x < TILE; x++) {
        const u = (x / TILE) * cells, ix = Math.floor(u), fx = smooth(u - ix), next = (ix + 1) % cells;
        const a = grid[low + ix] + (grid[low + next] - grid[low + ix]) * fx;
        const b = grid[high + ix] + (grid[high + next] - grid[high + ix]) * fx;
        const n = a + (b - a) * fy;
        // the large shapes as they are, the small ones folded: round puffs with sharp creases between them
        sums[y * TILE + x] += weight * (cells <= 8 ? n : Math.abs(n * 2 - 1));
      }
    }
  }
  let min = Infinity, max = -Infinity;
  for (const s of sums) {
    min = Math.min(min, s);
    max = Math.max(max, s);
  }
  const tex = new THREE.DataTexture(Uint8Array.from(sums, (s) => ((s - min) / (max - min)) * 255), TILE, TILE, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D clouds;
  uniform vec2 offset;
  uniform vec3 color;
  uniform float glow;
  varying vec2 vUv;
  void main() {
    vec2 at = vUv * vec2(0.42, 0.3) + offset;
    float back = texture2D(clouds, at * 1.6 + 0.37).r; // thinner clouds far behind, which the light shines through
    float near = texture2D(clouds, at).r; // the clouds in front: they stay black
    // the light ends where the clouds get thicker, not on a circle: a round patch would read as a moon
    float d = length(vUv) + (back - 0.5) * 0.7 + (near - 0.5) * 0.5;
    float edge = (1.0 - smoothstep(0.1, 0.8, d)) * (1.0 - smoothstep(0.7, 1.0, length(vUv)));
    if (edge <= 0.0) discard;
    float thick = near - 0.52 + length(vUv) * 0.2; // open in the middle, or some flashes would hardly show
    float gap = 1.0 - smoothstep(-0.02, 0.025, thick);
    float rim = smoothstep(-0.06, 0.0, thick) * (1.0 - smoothstep(0.0, 0.1, thick)); // light that creeps around the edge
    float core = exp(-d * d * 7.0);
    float shine = 0.2 + 0.8 * (1.0 - smoothstep(0.3, 0.65, back));
    float light = gap * shine * (0.25 + core * 0.7) + rim * 0.35 * (0.2 + core);
    gl_FragColor = vec4(mix(color, vec3(1.0), core * 0.15 * gap) * light * edge * glow, 1.0);
    // the colours of the picture, on the tiers without a pass for it
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export type Lightning = {
  mesh: THREE.Mesh;
  flash: (f: Flash, camera: THREE.Camera) => void;
  update: (dt: number, eye: THREE.Vector3) => void;
  clear: () => void;
  dispose: () => void;
};

// viewDistance: Quality.viewDistance. The card stands just within it and is sized to look the same from any distance.
export function createLightning(viewDistance: number): Lightning {
  const L = RENDER.storm.light;
  const distance = L.distance * viewDistance;
  const geo = new THREE.PlaneGeometry(2, 2);
  const map = cloudTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { clouds: { value: map }, offset: { value: new THREE.Vector2() }, color: { value: new THREE.Color(L.color) }, glow: { value: 0 } },
    transparent: true, // also keeps the ink outline away (world/outline.ts)
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.raycast = () => {}; // light is not solid
  mesh.renderOrder = -2; // behind everything see-through
  const toward = new THREE.Vector3();
  let age = Infinity;

  return {
    mesh,
    flash(f, camera) {
      camera.getWorldDirection(toward);
      const turn = Math.atan2(toward.z, toward.x) + f.turn;
      toward.set(Math.cos(turn) * Math.cos(f.height), Math.sin(f.height), Math.sin(turn) * Math.cos(f.height));
      mesh.position.set(0, 0, 0);
      mesh.lookAt(-toward.x, -toward.y, -toward.z);
      mesh.rotateZ(f.tilt);
      mesh.scale.set(L.size[0] * distance * f.size, L.size[1] * distance * f.size, 1);
      mat.uniforms.offset.value.set(...f.cloud);
      age = 0;
    },
    update(dt, eye) {
      if (age === Infinity) return;
      age += dt;
      // swells and dies away once: it never flickers
      const glow = THREE.MathUtils.smoothstep(age, 0, L.rise) * Math.exp(-Math.max(0, age - L.rise) / L.fade);
      if (age > L.rise && glow < 0.01) age = Infinity;
      mesh.visible = age !== Infinity;
      mat.uniforms.glow.value = glow * L.strength;
      mesh.position.copy(eye).addScaledVector(toward, distance); // as far away wherever he goes
    },
    clear() {
      age = Infinity;
      mesh.visible = false;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
