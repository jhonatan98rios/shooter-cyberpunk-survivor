import * as THREE from "three";
import { mulberry32, rand } from "../../core/math";

// Worn asphalt for the streets of the suburb: repaired patches, cracks and oil stains in a few flat tones, close to each
// other. Repeats every TILE metres along the street.

const TILE = 50; // m along the street
const PX = 20; // px per m
const SHADE = { patch: [0.08, 0.2], light: 0.06, crack: 0.42, oil: 0.22 } as const; // black over the asphalt; light: white
const COUNT = { patches: 9, cracks: 11, oil: 8 };

export function asphaltTexture(width: number): THREE.CanvasTexture {
  const rng = mulberry32(3307);
  const c = document.createElement("canvas");
  c.width = TILE * PX;
  c.height = width * PX;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  // everything is drawn a second time one tile to the left, so nothing is cut at the seam
  const twice = (draw: () => void) => {
    for (const x of [0, -c.width]) {
      g.save();
      g.translate(x, 0);
      draw();
      g.restore();
    }
  };
  for (let i = 0; i < COUNT.patches; i++) {
    const [x, y, w, h] = [rand(0, TILE, rng), rand(0, width - 2, rng), rand(2, 7, rng), rand(1.2, 3.4, rng)].map((v) => v * PX);
    const shade = i % 4 ? `rgba(0,0,0,${rand(SHADE.patch[0], SHADE.patch[1], rng)})` : `rgba(0,0,0,${SHADE.light})`;
    twice(() => {
      g.fillStyle = shade;
      g.fillRect(x, y, w, h);
      g.strokeStyle = `rgba(0,0,0,${SHADE.crack * 0.6})`; // the sealed edge
      g.lineWidth = 0.06 * PX;
      g.strokeRect(x, y, w, h);
    });
  }
  for (let i = 0; i < COUNT.oil; i++) {
    const [x, y, r] = [rand(0, TILE, rng), rand(1.5, width - 1.5, rng), rand(0.25, 0.7, rng)].map((v) => v * PX);
    twice(() => {
      g.fillStyle = `rgba(0,0,0,${SHADE.oil})`;
      g.beginPath();
      g.ellipse(x, y, r * 1.6, r, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
  for (let i = 0; i < COUNT.cracks; i++) {
    let x = rand(0, TILE, rng) * PX;
    let y = rand(0, width, rng) * PX;
    let way = rand(0, Math.PI * 2, rng);
    const path = [[x, y]];
    for (let k = 0; k < 9; k++) {
      way += rand(-0.7, 0.7, rng);
      x += Math.cos(way) * rand(0.3, 0.9, rng) * PX;
      y += Math.sin(way) * rand(0.3, 0.9, rng) * PX;
      path.push([x, y]);
    }
    twice(() => {
      g.strokeStyle = `rgba(0,0,0,${SHADE.crack})`;
      g.lineWidth = 0.045 * PX;
      g.beginPath();
      path.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// A flat piece of street, its middle at (x, z); turned: it runs along z. Laid out by place, so pieces of any length share the texture.
export function asphaltStrip(material: THREE.Material, width: number, length: number, x: number, z: number, turned: boolean): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(length, width);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * length) / TILE);
  const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2).rotateY(turned ? Math.PI / 2 : 0), material);
  mesh.position.set(x, 0, z);
  mesh.receiveShadow = true;
  return mesh;
}
