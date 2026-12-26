# Cyberpunk features: progress

Where the work on [cyberpunk-features.md](cyberpunk-features.md) stands. Branch: `feat/hacks-and-drones`. Updated after every step, so that the work can go on from here without the conversation.

| Phase | State |
|---|---|
| 1. Money and shop | Done, on `main` |
| 2. Car hack | Done |
| 3. Combat drones | Done |
| 4. Drone hack | Done |
| 5. RAM upgrades | Done |
| 6. Hack upgrades | Done |

## Log

### Phase 2: car hack (2026-12-25)

- `hacks/`: `ram.ts` and `car-hacks.ts` (pure, tested), `hacks.ts` (crosshair, wiring), `fx.ts` (ring and sparks), `sounds.ts`. Numbers in `config/hacks.ts`. HUD in `hud/HackHud.tsx`.
- Key `E`, Hack button on touch. A run reads what was bought when it starts.
- Checked in the browser: loading, effect, end, cancel when the car breaks, a kill gives XP, a police car, phone and desktop layout. Looking for a car takes 0.8 ms, 10 times per second.
- To know: a police car is mostly hacked when its crew is already out, because loading takes 3 s and it stops about 30 m away.

### Phase 3: combat drones (2026-12-25)

- `art/drone/build_drone.py` makes `public/3D/drone.glb` (about 600 triangles). `air/drone-pilot.ts` (pure, tested), `air/drones.ts` (scene). When they come: `drones()` in `game/director.ts`. Numbers in `config/drones.ts`.
- Checked in the browser: a group arrives in 5 s, shoots one at a time, falls to three pistol shots, explodes.

### Phase 4: drone hack (2026-12-25)

- `hacks/aim.ts` finds the drone near the crosshair. Shop item, same key, 2 RAM.
- Checked: nothing without the item, falls after 2 s, one reward, cancelled when it is shot down while loading.

### Phase 5: RAM upgrades (2026-12-25)

- `UPGRADES` in `config/economy.ts`, levels in `game/profile.ts`, cards in `hud/ShopMenu.tsx`. Profiles saved before still load.
- Checked: bought up to the last level on a phone layout; with 6 RAM three drones load side by side.

### Phase 6: versions (2026-12-25)

- `CAR_HACKS` and `DRONE_HACKS` in `config/hacks.ts`. The profile keeps the picked ones; a version is picked when bought if the RAM is enough.
- Checked: Longer 4 s, Explosive 3 s and breaks the car, Kamikaze and Ally hurt enemies, picking blocked without RAM.

### Extra: super jump (2026-12-25)

- Asked for after the plan. A plain jump was dropped: it would clear nothing. `player/jump.ts` (pure, tested), `fleet.floor` and the `reach` of `fleet.pushOut` for landing on cars, `player/jump-fx.ts`. Shop item `superJump`, the first one that is not a hack (`isHack` in `game/profile.ts`).
- Checked in the browser: with and without the item, key and button, standing on a car, the car leaving, damage in the air (20 hits in 20 s), death in the air, not in a car.

### Extra: surfing on cars (2026-12-25)

- `player/surf.ts` and `carry` in `player/movement.ts`. Checked in the browser on three hacked cars: a full circle at 12 m/s without slipping.
- 2026-12-26: the view turns with the car, and 5% of the shots hit him while it moves (`hitShare` in `core/target.ts`: officers, drones and the helicopter). Checked in the browser with ten officers around the car: 3 hits in 18 s surfing, 22 in 12 s standing on a parked one. With the LMG and no aiming, 0 to 2 of 17 to 36 bullets per ride hit somebody.

### Extra: tabs in the shop (2026-12-26)

- Hacks, passive implants (RAM) and active implants (super jump). `SHOP_TABS` in `config/economy.ts`, `onTab` in `game/profile.ts`.

### Implants, phase 1: Pangolin Skin and Smart hands (2026-12-26)

- The plan is in `implants.md`. Levels in `UPGRADES` (`config/economy.ts`), applied in `statsAt` (`player/stats.ts`). Only RAM needs a hack to be on sale (`needsHack`).
- Checked in the browser: bought to the last level, then 20% resistance and a 1.04 s pistol reload (1.35 s without) in the run, and the same numbers in the level-up menu.

### Implants, phase 2: dash (2026-12-26)

- `player/dash.ts`, `player/double-tap.ts`; `movement.update` takes the metres of the dash in place of his own steps.
- Checked in the browser: 6 m, once every 3 s, off a car roof, stopped by the buildings on both sides of the avenue, with the button. The key is only covered by `input.test.ts`: the test browser cannot lock the pointer. With ten officers around him: 0 hits in 1 s of dashes, 22 in the other 19 s.

### Implants, phase 3: grapple hook (2026-12-26)

- `player/grapple.ts` (pull, tested against fences, cars and slow frames), `player/hook.ts`, `player/hook-fx.ts`; `pull`, `perch` and `fling` in `player/movement.ts`.
- Checked in the browser: a parked car, a hacked car circling at 11.6 m/s (no slipping after), a drone (no damage from its explosion), a ganger (dies), an officer and a soldier (fall), no target, a dash that cuts the cable, death and restart, the Grab button at 740x360.

### Implants, phase 4: Falcon eyed (2026-12-26)

- `player/lock.ts` (choice and turn, tested), `player/optics.ts`, `core/highlight.ts`, the `focus` of `world/grade.ts`.
- Checked in the browser: chest and head (double damage), a head over a car, somebody hidden by a car, a drone, the cabin and the tail rotor of the helicopter (cabin when the rotor is hidden), nobody there, recharging, the glow on `low`, `high` and `max`, the panel at 740x360.

## Not done

- Balance of all numbers: it needs somebody playing from 3 to 5 stars. Look first at two or three hacks in parallel at x2 speed, and at Explosive against two basic hacks.
- Frame rate on a real phone.
