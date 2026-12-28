import { describe, expect, test } from "bun:test";
import { SUBURB } from "../maps/suburb";
import type { NeonPoint } from "./neon";
import { hazeCards } from "./haze";

const lamp = { x: 1, y: 8.7, z: 2 };
const shop: NeonPoint = { x: 5, y: 3.4, z: 6, color: 0xff2a8a, lot: 0 };
const sign: NeonPoint = { x: 7, y: 11, z: 6, color: 0x2ad4ff, lot: 0 };

describe("hazeCards", () => {
  test("a lamp has a halo at its head and mist on the ground below", () => {
    const cards = hazeCards({ lamps: [lamp], neon: [], leds: [] });
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({ x: 1, y: 8.7, z: 2, mist: false });
    expect(cards[1]).toMatchObject({ x: 1, y: 0, z: 2, mist: true });
  });

  test("a shopfront colours the mist and goes dark with its building, neon at sign height does nothing", () => {
    const cards = hazeCards({ lamps: [], neon: [shop, sign], leds: [] });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ x: 5, y: 0, z: 6, mist: true });
    expect(cards[0].light).toBe(shop);
  });

  test("in the suburb it has one dusty colour, whatever the light, and is weaker", () => {
    const green = { x: 0, z: 0, color: 0x8dff4a };
    const [{ color }] = hazeCards({ lamps: [], neon: [], leds: [green] }, SUBURB.mist);
    const [{ color: pure }] = hazeCards({ lamps: [], neon: [], leds: [green] });
    expect(color.r).toBeGreaterThan(color.g);
    expect(color.g).toBeGreaterThan(color.b);
    expect(color.g).toBeLessThan(pure.g / 2);
  });

  test("the mist takes the colour of its light", () => {
    const [{ color }] = hazeCards({ lamps: [], neon: [], leds: [{ x: 0, z: 0, color: 0xff2a8a }] });
    expect(color.r).toBeGreaterThan(color.b);
    expect(color.b).toBeGreaterThan(color.g);
  });
});
