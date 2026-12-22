# Bestiary and horde plan

Design for the horde gameplay: enemy classes, threat stars, player levels, and long-term ideas. Written on 2026-12-22.

> **Status: planned, not built.** Today the game has one enemy (`POLICE` in `app/city/config/enemies.ts`), always two alive. All balance numbers here are paper estimates and a starting point for playtesting. Once a part is built, the config files are the source of truth.

Units: metres, seconds.

---

## 1. Enemy classes

All classes use `police_1.glb` for now, told apart by colour and size. Each class has its own `model` field, so a new GLB can replace it later (with its own clips, hitboxes and muzzle position).

| Tier | Class | HP | Speed | Stops at | Damage / interval | XP | First seen |
|---|---|---|---|---|---|---|---|
| 1 | Ganger | 40 | 3.2 m/s | 6 m | 4 / 1.0 s | 1 | 1 star |
| 2 | Officer | 70 | 2.6 m/s | 12 m | 6 / 0.8 s | 2 | 2 stars |
| 3 | Riot | 180 | 2.2 m/s | 5 m | 9 / 1.1 s | 5 | 3 stars |
| 4 | Tactical | 130 | 3.4 m/s | 16 m | 7 / 0.35 s | 8 | 4 stars |
| 5 | Soldier | 300 | 7 m/s | 8 m | 14 / 0.4 s | 20 | 5 stars |

- **Ganger:** weak, comes in numbers.
- **Officer:** the common police, fights at medium range.
- **Riot:** a tank that walks into your face.
- **Tactical:** fast, long range, fires in bursts.
- **Soldier:** very fast and strong. Catches a walking player; only running gets away. The model has no run clip, so his feet will slide until one exists.

### Shared rules

- Only a limited number of enemies shoot at the same time, taking turns. The rest keep closing in.
- Hit chance falls with distance, and by up to 50% more while the player runs.
- An enemy left far behind reappears near the player, out of sight, with the HP he had.

---

## 2. Threat stars

- A horde lasts 45 s: continuous spawning with a peak at the end. The street does not need to be cleared.
- Every 2 hordes survived add a star. The fifth arrives at 6:00.
- Lower tiers keep coming, mixed with the new ones.

| Stars | Mix T1/T2/T3/T4/T5 (%) | Spawns per minute | Shooting at once |
|---|---|---|---|
| 1 | 100/0/0/0/0 | 30 | 3 |
| 2 | 65/35/0/0/0 | 40 | 4 |
| 3 | 45/35/20/0/0 | 46 | 5 |
| 4 | 35/30/20/15/0 | 52 | 6 |
| 5 | 10/15/20/25/30 | 70 | 8 |

**Five stars is meant to beat the player**, like the top wanted level in GTA. Every horde there adds 15% enemy HP and 10% enemy damage, without end, while the player stops growing at level 30. The goal becomes how long you last at five stars, and the death screen shows that time.

Most enemies alive at once, by quality tier: low 12, medium 16, high 24, max 32. One enemy is about 12,500 triangles.

---

## 3. Player progression

XP is awarded on the kill, with no pickup. Going from level N to the next costs `6 + 4 * (N - 1)` XP. Attributes grow automatically; upgrade cards come later.

| Attribute | Per level | Level 1 | Level 16 |
|---|---|---|---|
| Damage | +8% of the base | 20 | 44 |
| Time between shots | -3%, minimum 0.08 s | 0.17 s | 0.11 s |
| Reload | -3% | 1.35 s | 0.85 s |
| Magazine | +1 | 12 | 27 |
| Max HP | +8 | 100 | 220 |
| Resistance | +2%, maximum 40% | 0% | 30% |
| Movement speed | +1.5%, maximum +25% | 4.5 m/s | 5.5 m/s |

- Holding the trigger keeps firing (today it is one shot per click).
- Health regenerates after 4 s without damage, and a level-up heals 30%.
- Releasing the mouse pauses the game, as touch play already does.

### Balance estimate

Assumes the player lands 40% of the possible damage. "Needed" is the damage per second that kills everything that spawns.

| Moment | Player damage/s | Needed damage/s |
|---|---|---|
| 1 star starts | 28 | 20 |
| 2 stars | 42 | 34 |
| 3 stars | 64 | 60 |
| 4 stars | 84 | 78 |
| 5 stars | 126 | 202 |
| 5 stars, +1:30 | 206 | 267 |
| 5 stars, +3:00 | 284 | 353 |
| 5 stars, +4:30 | 284 | 467 |

---

## 4. Build order

1. **Player:** attributes, XP, levels, hold to fire, healing, pause.
2. **Enemies:** the five classes, reused models (pool), shooting in turns.
3. **Hordes:** the director that spawns them, stars, full HUD.
4. **Tuning:** playtest, frame rate at the enemy cap, balance, README.

---

## 5. Long term: cyberpunk powers

**Ideas only, not part of the build order above.** Do not add an ability system before this is scheduled.

| Idea | Who | Possible effect |
|---|---|---|
| Super speed | Soldier | Short dash with a trail |
| Electric weapon | Riot | Shock that slows the player |
| Thermal weapon | Tactical | Hits cause **burn**, damage over time, like the thermal weapons in Cyberpunk 2077 |
| Hacks | Netrunner (new class) | HUD glitches, blocked reload, running disabled |
| War tank, helicopter | 5 stars | Bosses or military support |

Open questions:

- Does burn stack or refresh with each hit?
- Does burn stop health regeneration, and does resistance reduce it?
- Can the player get these powers too, through upgrade cards?
