import { describe, expect, test } from "bun:test";
import { placesAt } from "../game/places";
import type { EnemyType } from "../enemies/types";
import { DESERT_FOES, GANGS_AND_POLICE, isMachine, POLICE, type Foes } from "./enemies";
import { PAY } from "./economy";
import { ROBOT, URUBU } from "./machines";
import { PLAYER } from "./player";
import { STARS } from "./threat";

// How hard a star of a map is, whatever its streets look like. fire: health per second it takes from somebody who stands in the
// open and is always hit: by the guns that have a turn, robots first, and by every Urubu, as they attack somebody in a car. onFoot: the same for somebody on foot, whom they attack one at a time. work: damage per second that kills everybody who comes. pay: $ per minute for killing them all.
const RAM = 7.5; // s between two times the same Urubu hits somebody who stands still, measured with rider-brain.ts

function hardness(foes: Foes, star: number): { fire: number; onFoot: number; work: number; pay: number } {
  const table = foes.stars ?? STARS;
  const more = foes.boost?.[star - 1];
  const places = foes.places?.[star - 1] ?? placesAt(star, table);
  const count = (kind: string) => places.reduce((n, p, tier) => n + (foes.tiers[tier][0] === kind ? p : 0), 0);
  const mean = (of: (one: EnemyType | "robot" | "urubu") => number, who: (one: EnemyType | "robot" | "urubu") => boolean = () => true) => {
    let [sum, n] = [0, 0];
    places.forEach((places, tier) => {
      const types = foes.tiers[tier].filter(who);
      if (!types.length) return;
      sum += places * (types.reduce((s, t) => s + of(t), 0) / types.length);
      n += places;
    });
    return n && sum / n;
  };
  const gun = ROBOT.gun;
  const burst = gun.aim + gun.shots * gun.interval + (gun.rest[0] + gun.rest[1]) / 2;
  const health = mean((t) => (isMachine(t) ? (t === "robot" ? ROBOT.health : URUBU.health) : t.health));
  const xp = mean((t) => (isMachine(t) ? (t === "robot" ? ROBOT.xp : URUBU.xp) : t.xp));
  const { shooters, perMinute } = table[star - 1];
  const robots = Math.min(count("robot"), Math.floor(shooters * ROBOT.turnShare));
  const guns =
    (robots * gun.damage * gun.shots) / burst +
    (shooters - robots) * mean((t) => (isMachine(t) ? 0 : t.damage / t.shotInterval), (t) => !isMachine(t));
  const fire = guns + (count("urubu") * URUBU.hit.damage) / RAM;
  const onFoot = guns + (count("urubu") && URUBU.hit.onFoot / URUBU.turns.every);
  const harder = (foes.base?.damage ?? 1) * (more?.damage ?? 1);
  return {
    fire: fire * harder,
    onFoot: onFoot * harder,
    work: (perMinute / 60) * health * (foes.base?.health ?? 1) * (more?.health ?? 1),
    pay: perMinute * xp * PAY.perXp * (foes.pay ?? 1),
  };
}

describe("the levels are a ladder", () => {
  const maps = [["downtown", POLICE], ["suburb", GANGS_AND_POLICE], ["desert", DESERT_FOES]] as const;
  if (process.env.SHOW) for (const [name, foes] of maps) console.log(name, STARS.map((_, i) => hardness(foes, i + 1)).map((h) => `${h.fire.toFixed(0)}(${h.onFoot.toFixed(0)})/${h.work.toFixed(0)}/$${h.pay.toFixed(0)}`).join("  "));

  for (let i = 1; i < maps.length; i++)
    test(`${maps[i][0]} begins harder than the third star of ${maps[i - 1][0]}`, () => {
      const [first, third] = [hardness(maps[i][1], 1), hardness(maps[i - 1][1], 3)];
      expect(first.fire).toBeGreaterThan(third.fire);
      expect(first.work).toBeGreaterThan(third.work);
      expect(first.pay).toBeGreaterThan(third.pay);
    });
  // Its first star has only Urubus: on foot it is easier on purpose, a moment to breathe between two attacks.
  test("the desert is harder than the third star of the suburb on foot too, from its second star on", () => {
    for (let star = 2; star <= STARS.length; star++) expect(hardness(DESERT_FOES, star).onFoot).toBeGreaterThan(hardness(GANGS_AND_POLICE, 3).onFoot);
  });
  test("an Urubu needs two hits for somebody on foot, at every star", () => {
    for (const { damage } of DESERT_FOES.boost!) expect(Math.ceil(PLAYER.hp / (URUBU.hit.onFoot * DESERT_FOES.base!.damage * damage))).toBe(2);
  });
  for (const [name, foes] of maps)
    test(`${name} gets harder with every star`, () => {
      for (let star = 2; star <= STARS.length; star++) {
        const [now, before] = [hardness(foes, star), hardness(foes, star - 1)];
        expect(now.work).toBeGreaterThan(before.work);
        expect(now.fire).toBeGreaterThan(before.fire);
        expect(now.onFoot).toBeGreaterThan(before.onFoot);
      }
    });
});
