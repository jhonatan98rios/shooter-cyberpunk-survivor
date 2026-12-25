// Which of some small moving targets the player means: the one closest to the middle of the screen. Pure.

type P3 = { x: number; y: number; z: number };

// dir: unit vector he looks along. angle: rad off the crosshair that still counts. Null when there is none.
export function closestToAim<T>(from: P3, dir: P3, targets: readonly T[], at: (t: T) => P3, range: number, angle: number): T | null {
  let best: T | null = null;
  let bestCos = Math.cos(angle);
  for (const t of targets) {
    const p = at(t);
    const [x, y, z] = [p.x - from.x, p.y - from.y, p.z - from.z];
    const d = Math.hypot(x, y, z);
    if (d === 0 || d > range) continue;
    const cos = (x * dir.x + y * dir.y + z * dir.z) / d;
    if (cos < bestCos) continue;
    bestCos = cos;
    best = t;
  }
  return best;
}
