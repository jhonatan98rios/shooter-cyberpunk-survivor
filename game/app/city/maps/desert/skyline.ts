import * as THREE from "three";
import { mulberry32, rand } from "../../core/math";

// The city, seen from the desert: kilometres away, enormous, never reached. About a thousand boxes in one draw call with
// windows drawn by the shader, and one dome with the light the city throws into the dust above the horizon. Both stand
// where they would really be, so the towers move against each other as he walks, but they are drawn behind everything, past the
// view distance of any quality tier. No fog of the game touches them: they have their own haze, thickest at the ground.

const CITY = { near: 2300, far: 5600, wide: 6200 }; // m from the middle of the map: the first and the last towers, and to each side
// m high, along x: the centre, and two others to the sides
const CENTRES = [{ x: 150, z: 3600, high: 1750, wide: 1050 }, { x: -2300, z: 3900, high: 1250, wide: 850 }, { x: 2700, z: 3500, high: 1150, wide: 950 }, { x: 5200, z: 4400, high: 900, wide: 1100 }, { x: -5000, z: 4200, high: 950, wide: 1200 }];
const NEON = [0xff2a8a, 0x2ad4ff, 0x8a4dff, 0xff7a2a, 0xff3355, 0xffb060];

const Kind = { Tower: 0, Giant: 0.4, Neon: 1, Beacon: 2, Screen: 3 } as const; // a giant is a tower with larger windows

function cityGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(90210);
  const position: number[] = [];
  const wall: number[] = []; // m along the face and up, for the windows; its seed; what it is
  const tint: number[] = [];
  const color = new THREE.Color();
  // Only the faces one can see from the desert: front, sides and none on top of it (he is always lower).
  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, turn: number, seed: number, kind: number, r: number, g: number, b: number) => {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const at = (a: number, c: number) => [x + a * cos + c * sin, z - a * sin + c * cos];
    const p = [at(-w / 2, d / 2), at(w / 2, d / 2), at(w / 2, -d / 2), at(-w / 2, -d / 2)];
    for (const [i, j, long, shade] of [[0, 1, w, 1], [1, 2, d, 0.55], [3, 0, d, 0.72]] as const) {
      const [a, c] = [p[i], p[j]];
      for (const [q, u, y] of [[a, 0, y0], [c, long, y0], [c, long, y1], [a, 0, y0], [c, long, y1], [a, 0, y1]] as const) {
        position.push(q[0], y, q[1]);
        wall.push(u, y, seed + i * 17, kind);
        tint.push(r * shade, g * shade, b * shade);
      }
    }
  };

  type Tower = { x: number; z: number; w: number; d: number; h: number };
  const towers: Tower[] = [];
  const height = (x: number, z: number) => CENTRES.reduce((h, c) => Math.max(h, c.high * Math.exp(-(((x - c.x) / c.wide) ** 2) - ((z - c.z) / 1500) ** 2)), 0);
  for (let z = CITY.near; z < CITY.far; z += 250) {
    for (let x = -CITY.wide; x < CITY.wide; x += rand(100, 200, rng)) {
      const tall = height(x, z);
      const h = Math.max(rand(90, 330, rng) + (z - CITY.near) * 0.05, tall * rand(0.35, 1, rng) ** 1.3);
      towers.push({ x, z: z + rand(-100, 100, rng), w: rand(70, 150, rng) * (h > 500 ? 1.25 : 1), d: rand(60, 120, rng), h });
    }
  }
  // the ones everybody knows: they tell him from anywhere where he is
  towers.push({ x: 120, z: 3050, w: 260, d: 230, h: 2250 }, { x: -330, z: 3300, w: 210, d: 200, h: 1700 }, { x: 560, z: 3400, w: 320, d: 170, h: 1450 }, { x: -2250, z: 3400, w: 280, d: 210, h: 1500 }, { x: 2650, z: 3100, w: 230, d: 230, h: 1380 });
  towers.sort((a, b) => b.z - a.z); // far ones first: they are drawn without a depth buffer of their own

  for (const { x, z, w, d, h } of towers) {
    const seed = Math.floor(rng() * 900) + 1;
    const tower = h > 1200 ? Kind.Giant : Kind.Tower;
    const turn = rand(-0.5, 0.5, rng);
    const dark = rand(0.75, 1.25, rng);
    color.setRGB(0.028 * dark, 0.022 * dark, 0.05 * dark);
    const steps = h > 300 ? 1 + Math.floor(rng() * 3) : rng() < 0.3 ? 2 : 1;
    let y = -60; // the ground there is lower than the dunes
    let k = 1;
    const neon = NEON[Math.floor(rng() * NEON.length)];
    for (let i = 0; i < steps; i++) {
      const top = i === steps - 1 ? h : h * (0.45 + (0.45 * (i + rng() * 0.6)) / steps);
      box(x, -z, w * k, d * k, y, top, turn, seed, tower, color.r, color.g, color.b);
      const c = new THREE.Color(neon);
      if (h > 260 && rng() < 0.55) box(x, -z, w * k + 5, d * k + 5, top - 7, top, turn, seed, Kind.Neon, c.r, c.g, c.b); // a line of light around its edge
      if (h > 380 && rng() < 0.45) {
        // and one down its corner
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
        const [a, b] = [(rng() < 0.5 ? -1 : 1) * (w * k) / 2, (d * k) / 2];
        box(x + a * cos + b * sin, -z - a * sin + b * cos, 8, 8, y + (top - y) * 0.2, top, turn, seed, Kind.Neon, c.r, c.g, c.b);
      }
      y = top;
      k *= rand(0.55, 0.8, rng);
    }
    if (h > 420) {
      const mast = h * rand(0.06, 0.16, rng);
      box(x, -z, 9, 9, h, h + mast, turn, seed, Kind.Tower, 0.03, 0.025, 0.05);
      box(x, -z, 15, 15, h + mast - 6, h + mast + 9, turn, seed, Kind.Beacon, 1, 0.09, 0.05);
    }
    if (h > 240 && z < 4300 && rng() < 0.16) {
      // a wall of a tower that is one picture
      const c = new THREE.Color(NEON[Math.floor(rng() * NEON.length)]);
      const sw = w * 0.55;
      const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
      box(x + (d / 2 + 4) * sin, -z + (d / 2 + 4) * cos, sw, 4, h * 0.42, h * 0.42 + sw * 1.9, turn, seed, Kind.Screen, c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("wall", new THREE.Float32BufferAttribute(wall, 4));
  g.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 3));
  return g;
}

// The light in the dust, towards `dir`: warm and low all along the city, violet above it, next to nothing behind him. Shared by both,
// so that the feet of the towers melt into it.
const GLOW = /* glsl */ `
  uniform vec3 fogColor;
  uniform vec3 warm;
  uniform vec3 cold;
  vec3 glowTo(vec3 dir) {
    float up = max(dir.y, 0.0);
    float city = smoothstep(-0.35, 1.0, -dir.z / max(length(dir.xz), 1e-4));
    float land = smoothstep(-0.05, 0.0, dir.y); // under the horizon it is dark ground, where the view distance ends before the dunes do
    return land * (warm * exp(-up * 9.0) * (0.05 + 0.95 * city * city) + cold * exp(-up * 3.2) * (0.12 + 0.88 * city));
  }
  // in the colours of the picture, on the tiers without a pass for it
  vec3 shown(vec3 c) {
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return gl_FragColor.rgb;
  }
`;

const domeVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position.z = gl_Position.w * 0.99999;
  }
`;
const domeFragment = /* glsl */ `
  varying vec3 vDir;
  ${GLOW}
  void main() {
    vec3 dir = normalize(vDir);
    if (dir.y < -0.12) discard;
    gl_FragColor = vec4(fogColor + shown(glowTo(dir)), 1.0);
  }
`;

const cityVertex = /* glsl */ `
  attribute vec4 wall;
  attribute vec3 tint;
  varying vec4 vWall;
  varying vec3 vTint;
  varying vec3 vWay;
  void main() {
    vWall = wall;
    vTint = tint;
    vWay = position - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w * 0.9999; // behind everything, and never cut off by the view distance
  }
`;
const cityFragment = /* glsl */ `
  uniform float time;
  varying vec4 vWall;
  varying vec3 vTint;
  varying vec3 vWay;
  ${GLOW}
  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  void main() {
    float kind = floor(vWall.w + 0.5);
    float far = length(vWay.xz);
    vec3 c = vTint;
    if (kind < 0.5) {
      // windows: whole floors dark or lit, warm or cold by the tower
      vec2 size = vWall.w > 0.2 ? vec2(26.0, 19.0) : vec2(14.0, 11.0); // the largest have the largest
      vec2 at = vWall.xy / size;
      vec2 cell = floor(at);
      float seed = floor(vWall.z + 0.5);
      float busy = 0.18 + 0.4 * hash(vec3(seed, 3.0, 1.0));
      float lit = step(1.0 - busy, hash(vec3(cell, seed))) * (0.3 + 0.7 * hash(vec3(cell.yx, seed + 5.0)));
      vec2 inside = abs(fract(at) - 0.5);
      lit *= step(inside.x, 0.36) * step(inside.y, 0.3);
      float small = clamp(max(fwidth(at.x), fwidth(at.y)) * 1.6 - 0.35, 0.0, 1.0); // too small to draw: their average
      lit = mix(lit, busy * 0.65 * 0.43, small);
      vec3 lamp = mix(vec3(1.0, 0.56, 0.24), vec3(0.45, 0.72, 1.0), step(0.62, hash(vec3(seed, 1.0, 7.0))));
      c += lamp * lit * 0.95;
    } else if (kind < 1.5) c *= 1.7;
    else if (kind < 2.5) c *= 0.15 + 2.6 * smoothstep(0.55, 0.95, sin(time * 1.6 + vWall.z)); // aircraft warning light
    else {
      float band = floor(vWall.y / 9.0 - time * 1.5);
      c *= 0.45 + 0.75 * hash(vec3(band, vWall.z, 2.0));
    }
    vec3 dir = normalize(vWay);
    // haze: more of it the farther away, and thick near the ground
    float up = vWall.y;
    float haze = 1.0 - exp(-far * (0.00006 + 0.00042 * exp(-max(up, 0.0) / 210.0)));
    vec3 own = shown(c);
    vec3 dust = fogColor + shown(glowTo(dir));
    gl_FragColor = vec4(mix(own, dust, haze), 1.0);
  }
`;

export function buildSkyline(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const time = { value: 0 };
  const colors = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), warm: { value: new THREE.Color(0.62, 0.23, 0.1) }, cold: { value: new THREE.Color(0.13, 0.045, 0.16) }, time });
  const layer = (geo: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, side: THREE.Side, order: number) => {
    // see-through only by name: drawn after everything solid, so no pixel is painted twice, and without an ink outline
    const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: colors(), fog: true, transparent: true, depthWrite: false, side });
    mat.uniforms.time = time;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.renderOrder = order;
    group.add(mesh);
  };
  layer(new THREE.SphereGeometry(1, 48, 24), domeVertex, domeFragment, THREE.BackSide, -10);
  layer(cityGeometry(), cityVertex, cityFragment, THREE.DoubleSide, -9);
  return {
    group,
    update(t) {
      time.value = t;
    },
  };
}
