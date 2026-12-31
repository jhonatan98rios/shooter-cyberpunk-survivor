import { describe, expect, test } from "bun:test";
import { ITEM_IDS, ITEMS, PAY } from "../config/economy";
import { createEarnings, dollars } from "./earnings";

describe("earnings", () => {
  test("a run with nothing done is worth nothing", () => {
    expect(createEarnings().total(0)).toBe(0);
  });

  test("kills pay by their XP, hordes a fixed sum", () => {
    const e = createEarnings();
    e.kill(1);
    e.kill(20);
    expect(e.total(0)).toBe(21 * PAY.perXp);
    expect(e.total(3)).toBe(21 * PAY.perXp + 3 * PAY.horde);
  });

  test("a later map pays more for a kill, the same for a horde", () => {
    const e = createEarnings(4);
    e.kill(5);
    expect(e.total(2)).toBe(20 * PAY.perXp + 2 * PAY.horde);
  });

  test("a run is paid once, the next one again", () => {
    const e = createEarnings();
    e.kill(2);
    expect(e.payOut(1)).toBe(2 * PAY.perXp + PAY.horde);
    expect(e.payOut(1)).toBe(0);
    expect(e.total(1)).toBe(2 * PAY.perXp + PAY.horde); // still shown on the death screen
    e.reset();
    expect(e.total(0)).toBe(0);
    e.kill(1);
    expect(e.payOut(0)).toBe(PAY.perXp);
  });

  test("everything in the shop costs whole dollars", () => {
    for (const id of ITEM_IDS) {
      expect(ITEMS[id].price).toBeGreaterThan(0);
      expect(Number.isInteger(ITEMS[id].price)).toBe(true);
    }
  });

  test("money is written with thousands", () => {
    expect(dollars(0)).toBe("$0");
    expect(dollars(12500)).toBe("$12,500");
  });
});
