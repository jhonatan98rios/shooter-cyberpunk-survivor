import { describe, expect, test } from "bun:test";
import { ENEMIES, OFFICER, SOLDIER } from "./enemies";
import { PLAYER } from "./player";

describe("enemy classes", () => {
  test("names are unique, and a higher tier is worth more XP", () => {
    expect(new Set(ENEMIES.map((e) => e.name)).size).toBe(ENEMIES.length);
    for (let i = 1; i < ENEMIES.length; i++) expect(ENEMIES[i].xp).toBeGreaterThan(ENEMIES[i - 1].xp);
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
  test("a soldier outruns a walking player but not a running one", () => {
    expect(SOLDIER.walkSpeed).toBeGreaterThan(PLAYER.walkSpeed);
    expect(SOLDIER.walkSpeed).toBeLessThan(PLAYER.runSpeed);
  });
});
