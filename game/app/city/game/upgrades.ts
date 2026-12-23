import type { WeaponId } from "../config/weapons";

// The cards of a level-up: he takes one of them. The weapon comes from the draw (draw.ts).

export type Upgrade = { kind: "weapon"; id: WeaponId } | { kind: "health" };

export const offer = (weapon: WeaponId | null): Upgrade[] => [...(weapon ? [{ kind: "weapon", id: weapon } as const] : []), { kind: "health" }];
