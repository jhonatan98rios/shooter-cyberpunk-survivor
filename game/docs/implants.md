# Implants: plan

New implants for the shop, by phase. A phase is built only when its owner says so. Prices are first guesses.

| Phase | Tab | Implant | Price | State |
|---|---|---|---|---|
| 1 | Passive | Pangolin Skin, 3 levels | $400 / $800 / $1600 | Built (2026-12-26) |
| 1 | Passive | Smart hands, 3 levels | $400 / $800 / $1600 | Built (2026-12-26) |
| 2 | Active | Dash | $700 | Built (2026-12-26) |
| 3 | Active | Grapple hook, needs the super jump | $900 | Built (2026-12-26) |
| 4 | Passive | Falcon eyed, 3 levels | $400 / $800 / $1600 | Built (2026-12-26) |
| 5 | Passive | Jaguar Bite, 5 levels | $300 / $600 / $1000 / $1600 / $2400 | Built (2026-12-31) |
| 5 | Passive | Whale Heart, 5 levels | $300 / $600 / $1000 / $1600 / $2400 | Built (2026-12-31) |

What is bought always works: there are no slots to fill. The new passives are always on sale; RAM stays hidden until he owns a hack.

## Phase 1: passives

- Pangolin Skin: 7%, 14%, 20% less damage. Smart hands: reloads 10%, 20%, 30% faster.
- They multiply with what the levels of a run give. At level 50, 40% armour and the last implant remove 52% of the damage.

## Phase 5: strength

- Jaguar Bite: x1.25, x1.5, x1.8, x2.1, x2.5 damage of every weapon. Whale Heart: the same for his health.
- They multiply with what the levels and the cards of a run give. Hacks, the kick of the hook and cars are not changed.
- They are the way up the ladder of the maps (`docs/bestiary.md`): with everything bought, the first star of the desert feels about like the third of downtown without anything.

## Phase 2: dash

- `Shift` twice within 0.3 s, or the Run button twice. One press still runs.
- 6 m in 0.2 s, flat, the way he looks. Works on the ground, in the air and off a car. He passes through people; walls, fences and cars he is not above stop him. Moved in steps of 0.3 m at most, or he would cross a fence.
- No damage of any kind during those 0.2 s. Ready again after 3 s, shown on the HUD.
- Light motion blur in the final colour pass (`high` and `max`). `medium` and `low` have no such pass: a quick change of the field of view instead.

## Phase 3: grapple hook

- In the air the jump button becomes Grab. It takes what is closest to the crosshair within 25 m, with no building in between, and a mark shows it. With no target it clicks and costs nothing. Ready again after 4 s.
- A visible cable pulls him at 30 m/s and follows a moving target. It ends at a wall, when the target is gone, or after 1 s. He can be hit on the way. It must never take him over a fence.
- On foot: a kick, 60 damage, and everybody within 2 m falls. A car: he lands on its roof. A drone: it falls, and he gets a push upwards. The helicopter cannot be hooked.

## Phase 4: Falcon eyed

- Level 1: enemies stand out while he aims. Level 2: aim twice turns to the body of the one closest to the crosshair. Level 3: to the head, or the tail rotor of the helicopter. Ready again after 6 s. No critical hits.

## Names

- No names from other games or brands. Nature is almost gone in this world and animals are close to legends: some implants carry their names.

## Risks

- Windows opens Sticky Keys after five presses of `Shift` in a row. If it gets in the way, the dash needs a key of its own.
- A drone explodes when it falls: the push has to take him out of reach.
