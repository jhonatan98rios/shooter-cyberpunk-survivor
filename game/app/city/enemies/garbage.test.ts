import { describe, expect, test } from "bun:test";
import { OFFICER, SOLDIER } from "../config/enemies";
import { PLAYER } from "../config/player";
import { rectFromCentre } from "../core/collision";
import { mulberry32 } from "../core/math";
import { shapeOf } from "../maps/lot";
import { SUBURB } from "../maps/suburb";
import { STREET_Z } from "../maps/suburb/plan";
import { think } from "./brain";
import { Enemy } from "./enemy";
import { createRoofs } from "./roofs";

const DT = 1 / 30;
const rects = [...SUBURB.fences.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)), ...[...SUBURB.lots, ...SUBURB.props!].flatMap(shapeOf)];
const nav = SUBURB.footNav!;

// Behind the garbage of the suburb the player has cover, but not a place where nobody ever finds him.
describe.each([["a weak enemy", OFFICER], ["one who can jump", SOLDIER]] as const)("%s", (_, type) => {
  test("gets to see a target behind any skip or pile, standing or crouching", () => {
    const roofs = createRoofs(rects, nav);
    const never: string[] = [];
    for (const prop of SUBURB.props!) {
      const shapes = shapeOf(prop);
      const [z0, z1] = [Math.min(...shapes.map((r) => r.z0)) - 0.5, Math.max(...shapes.map((r) => r.z1)) + 0.5];
      for (const z of [z0, z1]) for (const y of [PLAYER.crouch.eyeHeight, PLAYER.eyeHeight]) for (const from of [-30, 0, 30]) for (const slot of [0, 1]) {
        const target = { x: shapes[0].x0 + 0.5, z, y };
        const street = Math.sign(z) * STREET_Z;
        const e = new Enemy(type, slot, mulberry32(slot + 5));
        e.place({ x: Math.max(-120, Math.min(120, target.x + from)), z: from ? street : street + (z < street ? 6 : -6) }, target);
        let [t, seen] = [0, 0];
        for (; t < 20 && seen < 0.5; t += DT) {
          roofs.watch(target, DT);
          e.fly(DT, rects);
          if (think(nav, e, target, true, [e], rects, DT, roofs).ready) seen += DT;
        }
        if (process.env.SHOW && t > 9) console.log(prop.id, z.toFixed(1), y, from, slot, t.toFixed(1), e.x.toFixed(1), e.z.toFixed(1));
        if (seen < 0.5) never.push(`${prop.id} z ${z.toFixed(1)} y ${y} from ${from}: he is at ${e.x.toFixed(1)},${e.z.toFixed(1)}`);
      }
    }
    expect(never).toEqual([]);
  }, 60000);
});
