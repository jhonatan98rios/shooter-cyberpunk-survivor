import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ENEMIES, OFFICER, SOLDIER } from "./enemies";
import { PLAYER } from "./player";

describe("enemy classes", () => {
  test("names are unique, and a higher tier is worth more XP", () => {
    expect(new Set(ENEMIES.map((e) => e.name)).size).toBe(ENEMIES.length);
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
  test("everybody stops inside his own firing range, and can spawn inside the leash", () => {
    for (const e of ENEMIES) {
      expect(e.stopDist).toBeLessThan(e.fireRange);
      expect(e.spawn.dist + e.spawn.jitter).toBeLessThan(e.leash);
    }
  });
  test("the head sits on top of the body at every size", () => {
    for (const e of ENEMIES) {
      const { body, head } = e.hitbox;
      expect(head.y + head.radius).toBeCloseTo((e.height / OFFICER.height) * (OFFICER.hitbox.head.y + OFFICER.hitbox.head.radius));
      expect(head.y - head.radius).toBeGreaterThan(body.y + body.size[1] / 2 - 0.05);
    }
  });
  // the game skips a clip or a bone it does not find, without a word
  test("every model has the clips and the limp bones its type names", () => {
    for (const e of ENEMIES) {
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
