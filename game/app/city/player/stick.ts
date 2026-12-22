// Pure math for the touch controls: the floating move stick and the drag-to-look. No DOM here, so
// it is unit tested (stick.test.ts). Numbers come from TOUCH in config/player.ts.

export type StickConfig = { radius: number; deadzone: number; follow: boolean };

// A move stick that appears where the finger lands. Screen pixels, y down. `x`, `y` are the output in
// -1..1 with y up (forward), already past the dead zone.
export type Stick = {
  id: number; // pointerId of the finger, -1 when idle
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  x: number;
  y: number;
};

export const createStick = (): Stick => ({ id: -1, baseX: 0, baseY: 0, knobX: 0, knobY: 0, x: 0, y: 0 });

export function stickStart(s: Stick, id: number, px: number, py: number) {
  s.id = id;
  s.baseX = s.knobX = px;
  s.baseY = s.knobY = py;
  s.x = s.y = 0;
}

export function stickMove(s: Stick, px: number, py: number, cfg: StickConfig) {
  let dx = px - s.baseX;
  let dy = py - s.baseY;
  let dist = Math.hypot(dx, dy);
  if (dist > cfg.radius) {
    const over = dist - cfg.radius;
    if (cfg.follow) {
      // drag the centre along so turning back does not need the finger to cross the old centre
      s.baseX += (dx / dist) * over;
      s.baseY += (dy / dist) * over;
      dx = px - s.baseX;
      dy = py - s.baseY;
      dist = cfg.radius;
    } else {
      dx *= cfg.radius / dist;
      dy *= cfg.radius / dist;
      dist = cfg.radius;
    }
  }
  s.knobX = s.baseX + dx;
  s.knobY = s.baseY + dy;
  const m = dist / cfg.radius;
  if (m <= cfg.deadzone || dist === 0) {
    s.x = s.y = 0;
    return;
  }
  const k = (m - cfg.deadzone) / (1 - cfg.deadzone) / dist; // rescale so the edge of the dead zone is 0
  s.x = dx * k;
  s.y = -dy * k;
}

export function stickEnd(s: Stick) {
  s.id = -1;
  s.x = s.y = 0;
  s.knobX = s.baseX;
  s.knobY = s.baseY;
}

// Drag-to-look: pixels dragged turn the view. Dragging right turns right (yaw goes down), dragging up
// looks up. Returns the new yaw and pitch; pitch is clamped to ±maxPitch.
export function look(yaw: number, pitch: number, dxPx: number, dyPx: number, speed: number, maxPitch: number) {
  const p = pitch - dyPx * speed;
  return { yaw: yaw - dxPx * speed, pitch: Math.max(-maxPitch, Math.min(maxPitch, p)) };
}
