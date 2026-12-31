import * as THREE from "three";
import { mulberry32 } from "../../core/math";
import { FINE } from "./dunes";
import { dunes } from "./plan";

// The sand as one sees it: square pieces, each with a fine, a middle and a coarse mesh by distance. Only the pieces in view
// are drawn. Bullets do not test any of their triangles: they walk along the height of the dunes.

const PIECE = 96; // m
const LEVELS = [{ step: 3, from: 0 }, { step: 6, from: 150 }, { step: 12, from: 300 }]; // m between two points; m away
const REACH = { x: 11, z: 9 }; // pieces to each side: past the end of the map as far as one can see
const SKIRT = 2; // m the edge of a piece hangs down: no gaps between a fine and a coarse one
const TILE = 5; // m until the ripples repeat
const PX = 512;

const SAND = { light: 0xd6b490, dark: 0x94765f, flat: 0xb08e72 }; // on the crests, on the steep faces, between the dunes

// Ripples of the wind, across it, with a hard dark side: flat tones, as everything in this game. Returns the colour and the slopes.
function ripples(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const rng = mulberry32(3307);
  const waves = Array.from({ length: 5 }, (_, i) => ({ kx: i + 1, kz: Math.round(rng() * 4 - 2), at: rng() * 6.28, by: 0.55 / (i + 1) }));
  const height = new Float32Array(PX * PX);
  const T = Math.PI * 2;
  for (let j = 0; j < PX; j++) {
    for (let i = 0; i < PX; i++) {
      const [u, v] = [i / PX, j / PX];
      let bend = 0;
      for (const w of waves) bend += Math.sin(T * (w.kx * u + w.kz * v) + w.at) * w.by;
      const t = v * 26 + bend; // whole waves: it repeats without a seam
      const k = t - Math.floor(t);
      const strong = 0.5 + 0.35 * Math.sin(T * (u + 2 * v) + 1) * Math.sin(T * (2 * u - v));
      height[j * PX + i] = (k < 0.72 ? k / 0.72 : (1 - k) / 0.28) * strong;
    }
  }
  const color = new Uint8Array(PX * PX * 4);
  const slope = new Uint8Array(PX * PX * 4);
  for (let j = 0; j < PX; j++) {
    for (let i = 0; i < PX; i++) {
      const at = j * PX + i;
      const dx = height[j * PX + ((i + 1) % PX)] - height[j * PX + ((i + PX - 1) % PX)];
      const dz = height[((j + 1) % PX) * PX + i] - height[((j + PX - 1) % PX) * PX + i];
      const tone = 205 + 34 * height[at] - (dz < -0.05 ? 14 : 0) + (rng() - 0.5) * 12;
      color.set([tone, tone, tone, 255], at * 4);
      const l = Math.hypot(dx * 2.2, dz * 2.2, 1);
      slope.set([127.5 - (dx * 2.2 / l) * 127.5, 127.5 - (dz * 2.2 / l) * 127.5, 127.5 + 127.5 / l, 255], at * 4);
    }
  }
  const [map, normalMap] = [color, slope].map((data) => {
    const t = new THREE.DataTexture(data, PX, PX);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap };
}

function piece(x0: number, z0: number, step: number): THREE.BufferGeometry {
  const n = PIECE / step + 1;
  const side = n + 2; // with the skirt around it
  const position = new Float32Array(side * side * 3);
  const normal = new Float32Array(side * side * 3);
  const color = new Float32Array(side * side * 3);
  const uv = new Float32Array(side * side * 2);
  const [light, dark, flat, c] = [new THREE.Color(SAND.light), new THREE.Color(SAND.dark), new THREE.Color(SAND.flat), new THREE.Color()];
  const N = new THREE.Vector3();
  const clamp = (v: number) => Math.min(n - 1, Math.max(0, v));
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const at = j * side + i;
      const x = x0 + clamp(i - 1) * step;
      const z = z0 + clamp(j - 1) * step;
      const y = dunes(x, z);
      const skirt = i === 0 || j === 0 || i === side - 1 || j === side - 1;
      position.set([x, skirt ? y - SKIRT : y, z], at * 3);
      const e = FINE.step;
      N.set(dunes(x - e, z) - dunes(x + e, z), 2 * e, dunes(x, z - e) - dunes(x, z + e)).normalize();
      normal.set([N.x, N.y, N.z], at * 3);
      const bulge = y - (dunes(x, z - 15) + dunes(x, z + 15)) / 2; // over what is around it: a crest
      c.lerpColors(flat, light, THREE.MathUtils.smoothstep(bulge, -1.5, 2.5)).lerp(dark, THREE.MathUtils.smoothstep(N.z, 0.15, 0.5) * 0.8);
      color.set([c.r, c.g, c.b], at * 3);
      uv.set([x / TILE, z / TILE], at * 2);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < side - 1; j++) {
    for (let i = 0; i < side - 1; i++) {
      const a = j * side + i;
      index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1); // the same two triangles as in dunes.ts
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

// What bullets hit: no mesh, only the height.
class SandCollider extends THREE.Object3D {
  raycast(raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    const { origin: o, direction: d } = raycaster.ray;
    const far = Math.min(raycaster.far, 1500);
    const over = (t: number) => o.y + d.y * t - dunes(o.x + d.x * t, o.z + d.z * t);
    let from = raycaster.near;
    if (over(from) < 0) return; // from below
    while (from < far) {
      // no slope is steeper than 1.4: half as far as it is above the sand is always safe
      const to = Math.min(far, from + Math.max(0.4, over(from) * 0.5));
      if (over(to) < 0) {
        let [a, b] = [from, to];
        for (let i = 0; i < 12; i++) {
          const m = (a + b) / 2;
          if (over(m) < 0) b = m;
          else a = m;
        }
        const point = new THREE.Vector3(o.x + d.x * a, 0, o.z + d.z * a);
        point.y = dunes(point.x, point.z);
        const normal = new THREE.Vector3(dunes(point.x - 0.5, point.z) - dunes(point.x + 0.5, point.z), 1, dunes(point.x, point.z - 0.5) - dunes(point.x, point.z + 0.5)).normalize();
        hits.push({ distance: a, point, object: this, face: { a: 0, b: 0, c: 0, normal, materialIndex: 0 } });
        return;
      }
      from = to;
    }
  }
}

export function buildTerrain(): THREE.Group {
  const g = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...ripples(), normalScale: new THREE.Vector2(0.4, 0.4) });
  for (let i = -REACH.x; i < REACH.x; i++) {
    for (let j = -REACH.z; j < REACH.z; j++) {
      const [x, z] = [i * PIECE, j * PIECE];
      const inside = x >= -FINE.x && x < FINE.x && z >= -FINE.z && z < FINE.z;
      const lod = new THREE.LOD();
      lod.position.set(x + PIECE / 2, 0, z + PIECE / 2); // its distance is measured from here
      lod.raycast = () => false; // nor its children
      for (const { step, from } of inside ? LEVELS : LEVELS.slice(-1)) {
        const mesh = new THREE.Mesh(piece(x, z, step), material);
        mesh.position.set(-lod.position.x, 0, -lod.position.z);
        mesh.receiveShadow = true;
        mesh.raycast = () => {};
        lod.addLevel(mesh, inside ? from : 0);
      }
      g.add(lod);
    }
  }
  g.add(new SandCollider());
  return g;
}
