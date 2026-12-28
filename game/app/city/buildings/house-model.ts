import * as THREE from "three";
import { mulberry32 } from "../core/math";
import type { House } from "../maps/types";

// The fractured version of a plain house (maps/types.ts House): thin pieces of its walls and of its roof, hollow inside.
// Made in code because the houses are plain blocks and every one has its own size. For prepareFractured (fractured.ts):
// the same place and size as the whole one, its middle at x = z = 0 and its foot at y = 0.

const PIECE = { side: 3.2, thick: 0.35, most: 7 }; // m; most: pieces along one side, so a mansion is not a hundred of them
const SKEW = 0.22; // share of its width a cut leans or moves: straight ones would look like tiles

// Cuts through a length of `size` from -size/2: for each its place at the bottom and at the top.
function cuts(size: number, rng: () => number): [number, number][] {
  const n = Math.min(PIECE.most, Math.max(2, Math.round(size / PIECE.side)));
  const w = size / n;
  const off = () => (rng() - 0.5) * 2 * SKEW * w;
  return Array.from({ length: n + 1 }, (_, i) => {
    const at = -size / 2 + i * w;
    return i === 0 || i === n ? [at, at] : [at + off(), at + off()];
  });
}

type Corner = [number, number]; // in the plane of the slab

// A slab with these corners, counterclockwise, from depth 0 to -thick.
function slab(corners: Corner[], thick: number): THREE.BufferGeometry {
  const at: number[] = [];
  const quad = (...p: THREE.Vector3Tuple[]) => [0, 1, 2, 0, 2, 3].forEach((i) => at.push(...p[i]));
  const front = corners.map(([x, y]): THREE.Vector3Tuple => [x, y, 0]);
  const back = corners.map(([x, y]): THREE.Vector3Tuple => [x, y, -thick]);
  quad(front[0], front[1], front[2], front[3]);
  quad(back[3], back[2], back[1], back[0]);
  corners.forEach((_, i) => {
    const j = (i + 1) % corners.length;
    quad(front[i], back[i], back[j], front[j]);
  });
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function houseModel({ sx, sz, h }: House, material: THREE.Material, seed: number): THREE.Group {
  const rng = mulberry32(seed);
  const root = new THREE.Group();
  // plane: from the plane of a slab to the house
  const add = (corners: Corner[], plane: THREE.Matrix4) => {
    const geometry = slab(corners, PIECE.thick).applyMatrix4(plane);
    geometry.computeBoundingBox();
    const middle = geometry.boundingBox!.getCenter(new THREE.Vector3());
    const mesh = new THREE.Mesh(geometry.translate(-middle.x, -middle.y, -middle.z), material);
    mesh.name = `Block_${root.children.length}`;
    mesh.position.copy(middle);
    root.add(mesh);
  };

  const roof = h - PIECE.thick;
  const wall = (width: number, turn: number, out: number) => {
    const plane = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeTranslation(0, 0, out));
    const c = cuts(width, rng);
    const middle = c.map(() => roof * (0.5 + (rng() - 0.5) * SKEW)); // in two, or whole walls would stay up
    for (let i = 0; i + 1 < c.length; i++) {
      const [a, b] = [c[i], c[i + 1]];
      const across = ([low, high]: [number, number], y: number) => low + ((high - low) * y) / roof;
      const [ya, yb] = [middle[i], middle[i + 1]];
      add([[a[0], 0], [b[0], 0], [across(b, yb), yb], [across(a, ya), ya]], plane);
      add([[across(a, ya), ya], [across(b, yb), yb], [b[1], roof], [a[1], roof]], plane);
    }
  };
  wall(sx, 0, sz / 2);
  wall(sx, Math.PI, sz / 2);
  wall(sz - 2 * PIECE.thick, Math.PI / 2, sx / 2);
  wall(sz - 2 * PIECE.thick, -Math.PI / 2, sx / 2);

  const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, h, 0); // y of the plane is -z of the house
  const xs = cuts(sx, rng);
  const ys = cuts(sz, rng);
  // The corners of the pieces, moved about but for the ones on the edge.
  const grid = xs.map((x, i) => ys.map((y, j): Corner => [x[j % 2], y[i % 2]]));
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) add([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], flat);
  return root;
}
