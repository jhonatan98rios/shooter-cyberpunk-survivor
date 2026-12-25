# Cyberpunk features: progress

Where the work on [cyberpunk-features.md](cyberpunk-features.md) stands. Branch: `feat/hacks-and-drones`. Updated after every step, so that the work can go on from here without the conversation.

| Phase | State |
|---|---|
| 1. Money and shop | Done, on `main` |
| 2. Car hack | Done |
| 3. Combat drones | In progress |
| 4. Drone hack | To do |
| 5. RAM upgrades | To do |
| 6. Hack upgrades | To do |

## Log

### Phase 2: car hack (2026-12-25)

- `hacks/`: `ram.ts` and `car-hacks.ts` (pure, tested), `hacks.ts` (crosshair, wiring), `fx.ts` (ring and sparks), `sounds.ts`. Numbers in `config/hacks.ts`. HUD in `hud/HackHud.tsx`.
- Key `E`, Hack button on touch. A run reads what was bought when it starts.
- Checked in the browser: loading, effect, end, cancel when the car breaks, a kill gives XP, a police car, phone and desktop layout. Looking for a car takes 0.8 ms, 10 times per second.
- To know: a police car is mostly hacked when its crew is already out, because loading takes 3 s and it stops about 30 m away.
