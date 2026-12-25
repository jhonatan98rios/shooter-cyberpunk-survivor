import * as THREE from "three";
import { mulberry32 } from "../core/math";
import type { Smoke } from "../fx/smoke";
import type { FallingBlock } from "./fall";

// The smoke of a building that comes down: charges that run up its walls, a cloud rolling along the ground, dust around
// the blocks in the air and where they hit. The charges hide the swap from the whole model to the fractured one.

const CHARGES = 72;
const CHARGE_SPOTS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]]; // x, z: 1 is the outer wall
const TALL = { from: 49, most: 2.4 }; // m: a taller building gets bigger cards, not more of them: up to `most` times at its top
const WIDE = { from: 15, most: 2.2 }; // m from its middle to a wall: the same for a wider building, at every height
const BASE_CLOUD = { time: 6, rate: 11 }; // s, cards per second
const TRAIL = { time: 7, rate: 26 };
const IMPACT = { drop: 5, perFrame: 2 }; // m/s a block has to lose in one frame to raise dust; cards per frame

export type Dust = {
  charges: (from: number, to: number) => void; // the ones between these shares of the way up, 0 to 1
  fall: (time: number, dt: number, blocks: readonly FallingBlock[]) => void; // time: s since the blocks were let go
};

// size: of the building, m. place: where it stands.
export function createDust(smoke: Smoke, size: { x: number; y: number; z: number }, place = new THREE.Matrix4(), seed = 5501): Dust {
  const rng = mulberry32(seed);
  const pick = (a: number, b: number) => a + (b - a) * rng();
  const turn = new THREE.Quaternion().setFromRotationMatrix(place);
  const centre = new THREE.Vector3().setFromMatrixPosition(place);
  const half = { x: size.x / 2, z: size.z / 2 };
  const tall = Math.min(TALL.most, Math.max(1, size.y / TALL.from));
  const grown = (share: number) => tall ** Math.min(1, Math.max(0, share)); // how much bigger, by the share of the way up
  const wide = Math.min(WIDE.most, Math.max(1, Math.max(half.x, half.z) / WIDE.from));
  const slow = Math.sqrt(tall); // a taller building takes this much longer to come down, and so does its dust
  let baseDue = 0; // cards owed, a fraction is carried to the next frame
  let trailDue = 0;

  return {
    charges(from, to) {
      for (let i = Math.ceil(from * CHARGES); i < to * CHARGES; i++) {
        const [x, z] = CHARGE_SPOTS[(i * 3) % CHARGE_SPOTS.length];
        const out = new THREE.Vector3(x, 0, z).normalize();
        // Bigger cards farther apart, so they cover the lower floors as well as the top.
        const high = grown(i / CHARGES);
        const up = tall > 1 ? (high - 1) / (tall - 1) : i / CHARGES;
        const big = Math.max(high, wide);
        const aside = 2.5 * wide ** 2; // fills the gaps between the spots
        smoke.add({
          at: new THREE.Vector3(x * half.x + pick(-aside, aside), 1 + up * (size.y - 2.6), z * half.z + pick(-aside, aside)).addScaledVector(out, big).applyMatrix4(place),
          vel: out.multiplyScalar(pick(2, 5)).setY(pick(-1, 1)).applyQuaternion(turn),
          drag: 1.6,
          size: [5 * big, pick(8, 10.5) * big],
          life: pick(3, 4.5),
          shade: pick(0.7, 1.1),
          heat: rng() < 0.35 ? 1 : 0,
        });
      }
    },
    fall(time, dt, blocks) {
      if (time < BASE_CLOUD.time * slow) {
        for (baseDue += dt * BASE_CLOUD.rate; baseDue >= 1; baseDue--) {
          const angle = pick(0, Math.PI * 2);
          const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
          smoke.add({
            at: out.clone().multiplyScalar(half.x + 0.3).setY(pick(1.5, 3.5) * slow).add(centre),
            vel: out.multiplyScalar(pick(10, 20)).setY(pick(0.2, 1.2)),
            drag: 0.8,
            size: [4 * Math.max(slow, wide), pick(8, 12) * Math.max(slow, wide)],
            life: pick(5, 8),
            shade: pick(0.65, 1),
          });
        }
      }
      if (time < TRAIL.time * slow) {
        for (trailDue += dt * TRAIL.rate; trailDue >= 1; trailDue--) {
          const b = blocks[Math.floor(rng() * blocks.length)];
          if (b.speed < 2) continue;
          const out = b.position.clone().sub(centre).setY(0).normalize();
          const big = Math.max(slow, wide, grown((b.position.y - centre.y) / size.y));
          smoke.add({
            at: out.clone().multiplyScalar(4 * big).add(b.position),
            vel: out.multiplyScalar(2).addScaledVector(b.velocity, 0.4),
            drag: 0.9,
            size: [4 * big, pick(7, 10) * big],
            life: pick(3, 4.5),
            shade: pick(0.7, 1.1),
          });
        }
      }
      let impacts = 0;
      for (const { position: p, lost } of blocks) {
        if (lost <= IMPACT.drop || impacts >= IMPACT.perFrame) continue;
        impacts++;
        smoke.add({
          at: new THREE.Vector3(p.x, Math.max(1.5, p.y - 2), p.z),
          vel: new THREE.Vector3(pick(-3, 3), pick(1, 3), pick(-3, 3)),
          drag: 1,
          size: [3 * slow, Math.min(10, 4 + lost * 0.5) * slow],
          life: pick(2.5, 4),
          shade: pick(0.8, 1.15),
        });
      }
    },
  };
}
