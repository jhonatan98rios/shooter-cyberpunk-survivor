# Bestiary

The horde gameplay: enemy classes, threat stars, player levels, and long-term ideas. Written on 2026-12-22.

> **Status: built**, except §4 (long-term ideas). The config files (`enemies.ts`, `threat.ts`, `progression.ts` in `app/city/config/`) are the source of truth: update this page when they change.

Units: metres, seconds.

---

## 1. Enemy classes

Each has a GLB in `public/3D/enemies/` (the officer's body is another model than the rest), a gas mask, all in dark, muted uniforms (they are police and special agents), told apart by the neon of the visor, the mask, the gun and the size: officer navy with blue lenses, trooper graphite with a white visor and an SMG, riot dark blue with blue lenses and a shotgun, tactical camouflage with purple lenses and a rifle, soldier black with a red visor and a machine gun. There is no gang class at the moment. The gun is only looks: damage and fire rate are in the table.

| Tier | Class | Height | HP | Speed | Stops at | Damage / interval | XP | First seen |
|---|---|---|---|---|---|---|---|---|
| 1 | Officer | 1.90 m | 40 | 2.6 m/s | 6 m | 4 / 1.0 s | 1 | 1 star |
| 2 | Trooper | 2.02 m | 75 | 3.3 m/s | 12 m | 6 / 0.8 s | 2 | 2 stars |
| 3 | Riot | 2.22 m | 135 | 4.2 m/s | 5 m | 8 / 0.65 s | 5 | 3 stars |
| 4 | Tactical | 2.02 m | 245 | 5.4 m/s | 16 m | 10 / 0.5 s | 10 | 4 stars |
| 5 | Soldier | 2.15 m | 450 | 7 m/s | 8 m | 14 / 0.4 s | 20 | 5 stars |

The heights are for somebody standing straight. All but the officer stoop when they walk and shoot (7% shorter, the gangsters 10%), so that heads are about level with the player's eyes (1.70 m).

Health, damage, fire rate, speed and XP grow by about the same factor from tier to tier: health x1.8, damage x1.4, fire rate x1.25, speed x1.3, XP x2. A test in `config/enemies.test.ts` checks it.

### The gangs of the suburb

In the suburb the first two tiers are gangsters instead of police: with 1 and 2 stars nobody else comes. From the third star on riot police, tactical and soldiers come as they do downtown, mixed with the gangs. Each gangster of a tier is as likely as the others. They are on average worth about the officer and the trooper (within 25%, tested), before what the map adds. They attack only the player.

| Tier | Class | Height | HP | Speed | Stops at | Damage / interval | XP |
|---|---|---|---|---|---|---|---|
| 1 | Runner | 2.02 m | 32 | 3.2 m/s | 5 m | 4 / 1.0 s | 1 |
| 1 | Scav | 2.06 m | 45 | 2.5 m/s | 6 m | 4 / 1.0 s | 1 |
| 2 | Looter | 2.12 m | 75 | 3.3 m/s | 12 m | 6 / 0.8 s | 2 |
| 2 | Spike | 2.18 m | 80 | 3.8 m/s | 5 m | 7 / 0.95 s | 2 |
| 2 | Brute | 2.30 m | 120 | 2.3 m/s | 9 m | 5 / 0.6 s | 3 |

The heights are for a man standing straight; walking and shooting they stoop and are 10% shorter. They come on foot only: police cars bring the third tier and up, so in the suburb the first car comes with the third star.

### The classes

- **Officer:** the common police. Weak, comes in numbers.
- **Trooper:** the armoured police, fights at medium range.
- **Riot:** fights at close range, almost as fast as a walking player.
- **Tactical:** long range, faster than a player who walks at level 1.
- **Soldier:** very fast and strong. Catches a walking player; only running gets away. His legs run at most 2.4 times the clip's 2.6 m/s, so his feet still slide a little.

### Shared rules

- Only a limited number of enemies shoot at the same time, taking turns. The rest keep closing in.
- Hit chance falls with distance, and by up to 50% more while the player runs.
- An enemy left behind (farther than 60 m and not closing in for 5 s) reappears near the player, out of sight, with the HP he had. If he was never hit, a stronger class takes his place, when that class has a free place (§2).
- When the player is on the move, 60% of the enemies come from ahead of him.

---

## 2. Threat stars

- A horde lasts 30 s: continuous spawning with a peak in the last 10 s. The street does not need to be cleared.
- Every 4 hordes survived add a star. The fifth arrives at 8:00.
- Lower tiers keep coming, mixed with the new ones.
- Every star has a limit of enemies alive at the same time, and a number of places for each tier: 3 for the strongest, 5 for the one before it, and the weaker ones share the rest evenly. It is the same at every graphics quality. The desert has places of its own (`docs/desert.md`).
- At the limit nobody comes and the spawn clock stands still. Then each new enemy takes one of the free places, at the star's pace.
- The crew of a police car (3, from two stars on, no officers: the weakest class comes on foot only) comes even on a full street, on top of the limit. They count like everybody else, from inside the car on: nobody else comes until the street is below the limit again.

| Stars | Limit | Places T1/T2/T3/T4/T5 | Spawns per minute | Shooting at once |
|---|---|---|---|---|
| 1 | 5 | 5/0/0/0/0 | 20 | 2 |
| 2 | 10 | 7/3/0/0/0 | 30 | 3 |
| 3 | 15 | 7/5/3/0/0 | 36 | 4 |
| 4 | 20 | 6/6/5/3/0 | 52 | 6 |
| 5 | 25 | 5/6/6/5/3 | 70 | 8 |

**The maps are a ladder.** The table above is downtown. The first star of each later map is harder than the third star of the map before it, so whoever has just won one is stuck in the next until he has bought more in the shop. Two things do it: more enemies from the start (`SUBURB_STARS`, `DESERT_STARS` in `config/threat.ts`, never more than 25) and more health and damage for all of them (`base` of `GANGS_AND_POLICE` and `DESERT_FOES`, `config/enemies.ts`). `config/ladder.test.ts` checks it.

Damage per second they deal to somebody who stands in the open / damage per second that kills all who come:

| Map | 1 star | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Downtown | 8 / 13 | 15 / 25 | 27 / 42 | 57 / 91 | 110 / 188 |
| Suburb | 34 / 46 | 48 / 65 | 74 / 101 | 126 / 185 | 211 / 337 |
| Desert, without drones and boss | 77 / 114 | 167 / 200 | 205 / 309 | 341 / 551 | 400 / 714 |

**Kills pay more on later maps:** x1 in downtown, x2 in the suburb, x4 in the desert (`pay` in `config/enemies.ts`). XP and the money of a horde stay the same. The first star of a map pays more per minute than the third of the one before, also checked by `ladder.test.ts`. Dollars per minute for killing all who come:

| Map | 1 star | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Downtown | 20 | 39 | 77 | 190 | 440 |
| Suburb | 84 | 119 | 209 | 442 | 916 |
| Desert, without drones and boss | 336 | 426 | 554 | 848 | 968 |

**Five stars is meant to beat the player**, like the top wanted level in GTA. Every horde there adds 15% enemy HP and 10% enemy damage, without end, while the player stops growing at level 50. The goal becomes how long you last at five stars, and the death screen shows that time.

**Winning a map:** surviving 4 hordes (2:00) at five stars, so 10:00 into the run (`WIN` in `config/threat.ts`). By the last of them enemies have 52% more health and 33% more damage. The player gets the badge of the map and the next map opens, both saved at once. The game then waits for his choice: **flee** ends the run, pays it and goes back to the menu; **fight** goes on with the same run, which is paid when he dies. It should hardly be possible in the first map without things from the shop.

### Attack helicopter (five stars)

The first one comes 20 s after the fifth star, then another 60 to 90 s after each crash. One at a time, instead of 5 normal spawns. It does not count for the limit. Numbers in `config/helicopter.ts`.

| What | Value |
|---|---|
| HP | 2500, plus the five-star bonus |
| Weak spot | tail fin and rotor: damage x2 |
| Gun | aims for 1 s (red searchlight), then 10 rounds of 5 damage; 55% hit, less while the player runs |
| Rockets | a pair every 12 s, 35 damage at the centre, 5 m radius; a ring on the ground shows each one 1.5 s before it lands |
| XP | 60, on the crash |

It flies 22 m over the roads, 35 to 50 m from the player, and passes over him now and then. Turning a corner breaks its line of sight until it follows. A car is no cover, but takes the damage for the player inside.

One enemy is about 8,000 triangles (the officer 13,300).

---

## 3. Player progression

XP is awarded on the kill, with no pickup. Going from level N to the next costs `8 + 8 * (N - 1)` XP. Attributes grow automatically, as in the table. On top of that the player takes one card per level: a new weapon drawn at random (four slots, he starts with the pistol; when full, it replaces one he chooses) or +10% maximum health. The table is without cards.

| Attribute | Per level | Level 1 | Level 16 | Level 50 (the last) |
|---|---|---|---|---|
| Damage (pistol) | +2% of the base, x2 at the last level | 20 | 26 | 40 |
| Reload speed (pistol) | +2% of the base, x2 at the last level | 1.35 s | 1.03 s | 0.68 s |
| Max HP | +8 | 150 | 270 | 542 |
| Resistance | +2%, maximum 40% | 0% | 30% | 40% |
| Movement speed | +1.5%, maximum +25% | 4.5 m/s | 5.5 m/s | 5.6 m/s |

The magazine and the rate of fire never change with the level: they are limits of the weapon, not of who holds it. An expert aims for more damage and reloads faster.

- Holding the trigger keeps firing.
- Health regenerates after 3 s without damage, and a level-up gives back half of the maximum.
- Releasing the mouse pauses the game.

### Balance estimate

Assumes the player lands 40% of the possible damage. "Needed" is the damage per second that kills everything that spawns, without police cars and the helicopter; a player who does less only meets a full street. Player damage is for the **pistol alone**: it is behind from the start, so the street tends to stay full until the player gets a better weapon from the upgrade cards.

| Moment | Player damage/s | Needed damage/s |
|---|---|---|
| 1 star starts | 10 | 13 |
| 2 stars | 11 | 25 |
| 3 stars | 12 | 42 |
| 4 stars | 12 | 91 |
| 5 stars | 13 | 188 |
| 5 stars, +1:00 | 13 | 249 |
| 5 stars, +2:00 | 14 | 329 |
| 5 stars, +3:00 | 14 | 436 |

### Simulated runs

> Measured before stars took twice as long, levels cost twice the XP and levels and cards gave less health (2026-12-28), before the balance pass of 2026-12-23 (slower pistols, tougher strong enemies, easier first stars) and before the limit per star, the extra health and the weaker guns of 2026-12-24, and before levels stopped raising the magazine and the rate of fire (2026-12-25). Not repeated since.

Headless runs with the real rules and simple bots, 6 runs each, 32 enemies at most. Median time of death; not a replacement for real playtests.

| Bot | Lasted | Stars reached |
|---|---|---|
| Stands still, never shoots | 0:26 | 1 |
| Only runs, never shoots | 2:07 | 2 |
| Beginner (35% of shots land) | 2:44 | 2 |
| Average (55%) | 6:20 | 5 |
| Good (75%) | 9:23 | 5 |

---

## 4. Long term: cyberpunk powers

**Ideas only.** Do not add an ability system before this is scheduled.

| Idea | Who | Possible effect |
|---|---|---|
| Super speed | Soldier | Short dash with a trail |
| Electric weapon | Riot | Shock that slows the player |
| Thermal weapon | Tactical | Hits cause **burn**, damage over time, like the thermal weapons in Cyberpunk 2077 |
| Hacks | Netrunner (new class) | HUD glitches, blocked reload, running disabled |
| War tank | 5 stars | Boss (the attack helicopter is built, see §2) |

Open questions:

- Does burn stack or refresh with each hit?
- Does burn stop health regeneration, and does resistance reduce it?
- Can the player get these powers too, through upgrade cards?
