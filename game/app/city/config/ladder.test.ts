import { describe, expect, test } from "bun:test";
import { placesAt } from "../game/places";
import type { EnemyType } from "../enemies/types";
import { DESERT_FOES, GANGS_AND_POLICE, isMachine, POLICE, type Foes } from "./enemies";
import { PAY } from "./economy";
import { ROBOT, URUBU } from "./machines";
import { STARS } from "./threat";

// How hard a star of a map is, whatever its streets look like. fire: health per second it takes from somebody who stands in the
// open and is always hit. work: damage per second that kills everybody who comes. pay: $ per minute for killing them all.
function hardness(foes: Foes, star: number): { fire: number; work: number; pay: number } {
  const table = foes.stars ?? STARS;
  const more = foes.boost?.[star - 1];
  const mean = (of: (one: EnemyType | "robot" | "urubu") => number) => {
    let [sum, n] = [0, 0];
    placesAt(star, table).forEach((places, tier) => {
      const types = foes.tiers[tier];
      if (!types.length) return;
      sum += places * (types.reduce((s, t) => s + of(t), 0) / types.length);
      n += places;
    });
    return sum / n;
  };
  const gun = ROBOT.gun;
  const burst = gun.aim + gun.shots * gun.interval + (gun.rest[0] + gun.rest[1]) / 2;
  const fire = mean((t) => (isMachine(t) ? (t === "robot" ? (gun.damage * gun.shots) / burst : 0) : t.damage / t.shotInterval));
  const health = mean((t) => (isMachine(t) ? (t === "robot" ? ROBOT.health : URUBU.health) : t.health));
  const xp = mean((t) => (isMachine(t) ? (t === "robot" ? ROBOT.xp : URUBU.xp) : t.xp));
  const { shooters, perMinute } = table[star - 1];
  return {
    fire: shooters * fire * (foes.base?.damage ?? 1) * (more?.damage ?? 1),
    work: (perMinute / 60) * health * (foes.base?.health ?? 1) * (more?.health ?? 1),
    pay: perMinute * xp * PAY.perXp * (foes.pay ?? 1),
  };
}

describe("the levels are a ladder", () => {
  const maps = [["downtown", POLICE], ["suburb", GANGS_AND_POLICE], ["desert", DESERT_FOES]] as const;
  if (process.env.SHOW) for (const [name, foes] of maps) console.log(name, STARS.map((_, i) => hardness(foes, i + 1)).map((h) => `${h.fire.toFixed(0)}/${h.work.toFixed(0)}/$${h.pay.toFixed(0)}`).join("  "));

  for (let i = 1; i < maps.length; i++)
    test(`${maps[i][0]} begins harder than the third star of ${maps[i - 1][0]}`, () => {
      const [first, third] = [hardness(maps[i][1], 1), hardness(maps[i - 1][1], 3)];
      expect(first.fire).toBeGreaterThan(third.fire);
      expect(first.work).toBeGreaterThan(third.work);
      expect(first.pay).toBeGreaterThan(third.pay);
    });
  for (const [name, foes] of maps)
    test(`${name} gets harder with every star`, () => {
      for (let star = 2; star <= STARS.length; star++) {
        const [now, before] = [hardness(foes, star), hardness(foes, star - 1)];
        expect(now.work).toBeGreaterThan(before.work);
        expect(now.fire).toBeGreaterThan(before.fire);
      }
    });
});
