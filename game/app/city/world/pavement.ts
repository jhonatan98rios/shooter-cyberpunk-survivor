import * as THREE from "three";
import { PAVEMENT } from "../config/world";
import { mulberry32 } from "../core/math";

// Concrete slabs on the sidewalks and medians, drawn for the flat-colour style of the game: thin joints, a few flat
// tones, now and then a crack or a stain with a hard edge. No grain and no relief, which would look like a photo.
// One texture for all of them, laid out by place in the world, so slabs are the same size everywhere and run on
// without a seam from one sidewalk to the next. Numbers in config/world.ts (PAVEMENT).

const PX = 1024;
const TILE = PAVEMENT.slab * PAVEMENT.slabs; // m until the pattern repeats

function slabTexture(): THREE.CanvasTexture {
  const P = PAVEMENT;
  const rng = mulberry32(P.seed);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PX;
  const g = canvas.getContext("2d")!;
  const side = PX / P.slabs;
  const m = PX / TILE; // px
  const ink = (shade: number) => `rgba(0,0,0,${shade})`;
  // every tone equally often, never the same order
  const tones = Array.from({ length: P.slabs ** 2 }, (_, i) => ({ tone: P.tones[i % P.tones.length], at: rng() })).sort((a, b) => a.at - b.at);
  tones.forEach(({ tone }, i) => {
    const x = (i % P.slabs) * side, y = Math.floor(i / P.slabs) * side;
    g.fillStyle = `rgb(${tone * 255},${tone * 255},${tone * 255})`;
    g.fillRect(x, y, side, side);
    g.save();
    g.beginPath();
    g.rect(x, y, side, side); // marks stay on their slab
    g.clip();
    if (P.cracked.includes(i)) {
      // from one side of the slab across a corner of it, in straight bits
      let cx = x + side * (0.3 + rng() * 0.4), cy = y;
      g.beginPath();
      g.moveTo(cx, cy);
      while (cy < y + side && cx < x + side) {
        cx += (rng() - 0.25) * 0.3 * m;
        cy += (0.08 + rng() * 0.14) * m;
        g.lineTo(cx, cy);
      }
      g.strokeStyle = ink(P.crack.shade);
      g.lineWidth = P.crack.width * m;
      g.stroke();
    }
    if (P.stained.includes(i)) {
      const cx = x + side * (0.35 + rng() * 0.3), cy = y + side * (0.35 + rng() * 0.3);
      const rim = Array.from({ length: 11 }, (_, k) => {
        const r = P.stain.radius * (0.55 + rng() * 0.6) * m;
        return [cx + Math.cos((k / 11) * Math.PI * 2) * r * 1.4, cy + Math.sin((k / 11) * Math.PI * 2) * r];
      });
      g.beginPath();
      // round bends through the middles between the points: a puddle that dried, not a cut-out
      for (let k = 0; k <= rim.length; k++) {
        const [ax, ay] = rim[k % rim.length], [bx, by] = rim[(k + 1) % rim.length];
        if (k === 0) g.moveTo((ax + bx) / 2, (ay + by) / 2);
        else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
      }
      g.fillStyle = ink(P.stain.shade);
      g.fill();
    }
    g.restore();
  });
  g.fillStyle = ink(P.joint.shade);
  const w = P.joint.width * m;
  for (let i = 0; i <= P.slabs; i++) {
    g.fillRect(i * side - w / 2, 0, w, PX); // half of the first and last one falls off: they meet when it repeats
    g.fillRect(0, i * side - w / 2, PX, w);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = PAVEMENT.anisotropy; // seen at a flat angle: without it the joints blur a few metres away
  return t;
}

export function pavementMaterial(color: number, roughness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, map: slabTexture() });
  // a texture only darkens: the colour makes up for it, so the street is as bright as without
  const mean = PAVEMENT.tones.reduce((sum, t) => sum + new THREE.Color().setRGB(t, t, t, THREE.SRGBColorSpace).r, 0) / PAVEMENT.tones.length;
  m.color.multiplyScalar(1 / mean);
  return m;
}

// Lays the slabs over a geometry that already stands where it belongs in the world. On upright sides the joints of
// the top run on down the kerb.
export function layPavement(geo: THREE.BufferGeometry) {
  const at = geo.getAttribute("position"), normal = geo.getAttribute("normal"), uv = geo.getAttribute("uv");
  const middle = PAVEMENT.slab / 2 / TILE; // away from any joint
  for (let i = 0; i < at.count; i++) {
    const nx = Math.abs(normal.getX(i)), nz = Math.abs(normal.getZ(i));
    const top = Math.abs(normal.getY(i)) > 0.5;
    uv.setXY(i, top || nz >= nx ? at.getX(i) / TILE : middle, top || nx > nz ? at.getZ(i) / TILE : middle);
  }
  uv.needsUpdate = true;
}
