import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DRONES } from "./drones";
import { BRUTE, DESERT_FOES, ENEMIES, GANGS_AND_POLICE, LOOTER, OFFICER, peopleOf, POLICE, RUNNER, SCAV, SOLDIER, SPIKE } from "./enemies";
import { PLAYER } from "./player";

const EVERYBODY = [...new Set([POLICE, GANGS_AND_POLICE, DESERT_FOES].flatMap(peopleOf))];

describe("enemy classes", () => {
  test("names are unique, and a higher tier is worth more XP", () => {
    expect(new Set(EVERYBODY.map((e) => e.name)).size).toBe(EVERYBODY.length);
    for (let i = 1; i < ENEMIES.length; i++) expect(ENEMIES[i].xp).toBeGreaterThan(ENEMIES[i - 1].xp);
  });
  test("health, damage, fire rate, speed and XP grow with the tier, by about the same factor each time", () => {
    const grows = (of: (e: (typeof ENEMIES)[number]) => number) => {
      const steps = ENEMIES.slice(1).map((e, i) => of(e) / of(ENEMIES[i]));
      const mean = (of(ENEMIES[ENEMIES.length - 1]) / of(ENEMIES[0])) ** (1 / steps.length);
      for (const s of steps) {
        expect(s).toBeGreaterThan(1);
        expect(Math.abs(s / mean - 1)).toBeLessThan(0.2);
      }
    };
    grows((e) => e.health);
    grows((e) => e.damage);
    grows((e) => 1 / e.shotInterval);
    grows((e) => e.walkSpeed);
    grows((e) => e.xp);
  });
  test("a gangster is worth about as much as the police of his tier, and none gets on a roof", () => {
    for (const tier of [0, 1]) {
      const types = peopleOf({ ...GANGS_AND_POLICE, tiers: [GANGS_AND_POLICE.tiers[tier]] });
      const mean = (of: (e: (typeof types)[number]) => number) => types.reduce((n, e) => n + of(e), 0) / types.length;
      for (const of of [(e) => e.health, (e) => e.walkSpeed, (e) => e.damage / e.shotInterval] as ((e: (typeof types)[number]) => number)[]) {
        expect(Math.abs(mean(of) / of(ENEMIES[tier]) - 1)).toBeLessThan(0.25);
      }
      for (const e of types) expect(e.leap).toBe(0);
    }
  });
  test("from the third tier on the police come to every map, and only they come by car", () => {
    expect(GANGS_AND_POLICE.tiers.slice(2)).toEqual(POLICE.tiers.slice(2));
    for (const f of [POLICE, GANGS_AND_POLICE]) for (const types of f.tiers.slice(f.crewFrom)) for (const e of types) expect(ENEMIES as readonly unknown[]).toContain(e);
  });
  test("the desert brings one kind per star: Urubus, robots, drones, gangsters, the boss", () => {
    const { tiers, places, stars, boss } = DESERT_FOES;
    expect(tiers.slice(0, 3)).toEqual([["urubu"], ["robot"], []]);
    expect(DRONES.fromStar).toBe(3);
    expect(tiers[3]).toEqual([RUNNER, SCAV, LOOTER, SPIKE, BRUTE]);
    expect([tiers[4], boss]).toEqual([[], true]);
    places!.forEach((row, i) => {
      expect(row.reduce((a, b) => a + b, 0)).toBe(stars![i].maxAlive);
      row.forEach((n, tier) => expect(n > 0).toBe(tier <= i && tiers[tier].length > 0));
    });
  });
  test("everybody stops inside his own firing range, and can spawn inside the leash", () => {
    for (const e of EVERYBODY) {
      expect(e.stopDist).toBeLessThan(e.fireRange);
      expect(e.spawn.dist + e.spawn.jitter).toBeLessThan(e.leash);
    }
  });
  test("the head sits on top of the body at every size", () => {
    for (const e of EVERYBODY) {
      const { body, head } = e.hitbox;
      const top = (e.radius / OFFICER.radius) * (OFFICER.hitbox.head.y + OFFICER.hitbox.head.radius); // his height as a man: spikes stick out of it
      expect((head.y + head.radius) / top).toBeWithin(0.94, 1.001); // lower for everybody but the officer, because they stoop
      expect(head.y + head.radius).toBeLessThanOrEqual(e.height + 0.02);
      expect(head.y - head.radius).toBeGreaterThan(body.y + body.size[1] / 2 - 0.05);
    }
  });
  // the game skips a clip or a bone it does not find, without a word
  test("every model has the clips and the limp bones its type names", () => {
    for (const e of EVERYBODY) {
      const glb = readFileSync(join(import.meta.dir, "../../../public", e.model));
      const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
      const names = (list: { name?: string }[]) => list.map((x) => x.name);
      for (const clip of Object.values(e.clips)) expect(names(json.animations)).toContain(clip);
      for (const bone of Object.keys(e.limp)) expect(names(json.nodes)).toContain(bone);
    }
  });
  test("a soldier outruns a walking player but not a running one", () => {
    expect(SOLDIER.walkSpeed).toBeGreaterThan(PLAYER.walkSpeed);
    expect(SOLDIER.walkSpeed).toBeLessThan(PLAYER.runSpeed);
  });
});
