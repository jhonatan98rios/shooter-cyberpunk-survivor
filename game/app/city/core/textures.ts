import * as THREE from "three";

// Small procedural textures drawn on a canvas.

// Round glow with a hot centre: muzzle flashes.
export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,200,120,0.8)");
  grad.addColorStop(1, "rgba(255,120,40,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Soft radial falloff (for ground glow). opaque: on black instead of transparent, for use as an alpha map.
export function radialTexture(opaque = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  if (opaque) g.fillRect(0, 0, 128, 128); // the default fill is black
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Vertical gradient (for light shafts). The canvas top is the cone apex, the lamp head.
export function shaftTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

// The houses, the garbage and the old cars of the suburb have one big picture each for everything (art/buildings/export_suburb.py).
const BAKED = "Suburb_Body";

// Makes those pictures smaller, for the light tiers: together they take far more memory than the rest of the game. Call it
// before the first draw, when nothing is on the GPU yet.
export function shrinkBaked(root: THREE.Object3D, scale: number) {
  if (scale >= 1) return;
  const done = new Set<THREE.Texture>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name !== BAKED) return;
    for (const t of [m.map, m.emissiveMap]) {
      if (!t || done.has(t)) continue;
      done.add(t);
      shrinkTexture(t, scale);
    }
  });
}

export function shrinkTexture(t: THREE.Texture, scale: number) {
  const image = t.image as ImageBitmap | HTMLImageElement;
  if (scale >= 1 || image.width * scale < 64) return; // a glow of one colour is tiny already
  const c = document.createElement("canvas");
  c.width = Math.round(image.width * scale);
  c.height = Math.round(image.height * scale);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(image, 0, 0, c.width, c.height);
  if ("close" in image) image.close();
  t.image = c;
  t.needsUpdate = true;
}
