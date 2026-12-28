import type { Accent, KeyLight } from "../../world/lighting";
import { AV2_Z } from "./plan";

// Light and target are both centred on z = zCentre (the middle of the map) so the direction stays
// (-260, 150, 110) towards the origin, from 1.7 times as far: the whole city is in front of the light. The
// shadow box is fitted around every building and the ring of avenues, as the light sees them, plus about 10 m.
export const KEY_LIGHT: KeyLight = {
  zCentre: 15,
  position: [-442, 255, 187],
  shadowBox: { left: -242, right: 352, top: 355, bottom: -250, near: 30, far: 960 },
};

// Two coloured lights at the crossing of A1 and the x = 0 street; a mirrored pair at A2 (z offset by AV2_Z).
export const ACCENTS: Accent[] = [
  { color: 0xff2a8a, intensity: 700, range: 90, position: [-14, 9, -14] },
  { color: 0x2ad4ff, intensity: 700, range: 90, position: [14, 9, 14] },
  { color: 0xff2a8a, intensity: 700, range: 90, position: [-14, 9, AV2_Z - 14] },
  { color: 0x2ad4ff, intensity: 700, range: 90, position: [14, 9, AV2_Z + 14] },
];
