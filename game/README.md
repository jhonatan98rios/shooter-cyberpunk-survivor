# Cyberpunk Psycho Survivor

A browser action-survival game built with **TypeScript**, **Three.js** and **Rapier** physics. The player is a cyberpsycho who causes chaos in a futuristic city, survives escalating waves of police, and levels up between fights, Vampire Survivors style.

> **Status: playable prototype.** `/city` is a first-person survival run: hordes of five enemy classes, threat stars, XP, levels and upgrade cards, ten weapons in four slots, parked cars to steal, drive and blow up, and police who arrive by car. `/simulation` is a separate building-demolition demo. Traffic and cyberpunk powers are planned, not built.

---

## 1. Game concept

The game mixes three references:

| Reference | What we take from it |
|---|---|
| **Rampage** / Hulk Ultimate Destruction | Urban destruction: cars, facades, walls and buildings break apart. The sense of power comes from wrecking the city. |
| **Vampire Survivors** | Survival loop: enemies keep coming, XP drops, level-ups, simple weapon and upgrade choices, rising difficulty. |
| **Cyberpunk 2077 / GTA** | Futuristic city, gangs, police, and a **wanted-level system** (stars) that controls how hard the response is. |

### Core loop

1. The player enters an urban area and fights enemies.
2. Kills drop XP. XP levels the player up.
3. Each level-up offers a simple upgrade (fixed-stat weapon or stat bonus).
4. Threat (stars) rises over time and with destruction. Stronger units appear.
5. Late game escalates to military containment.

### Threat (star) ladder

| Stars | Enemies |
|---|---|
| 1 | Local gangs, common police |
| 2 | Police reinforcements, tougher enemies |
| 3 | Tactical units |
| 4 | Elite squads, heavy equipment |
| 5 | Military and advanced containment forces |

The system should drive difficulty (count, composition, durability) through data, so new enemy categories can be added without rewriting the spawner.

### The city is the main character

The city is a core pillar, not a backdrop. The target is a *minimally realistic* city, not Cyberpunk 2077 scale. The reference point for the look is closer to **GTA III / GTA San Andreas on PS2**, low-poly and browser-friendly.

> **Open question:** the original brief (no longer in the repo) asked for a cel-shaded, Spider-Man: Into the Spider-Verse look. The latest direction says PS2-era GTA III / San Andreas graphics. These are not reconciled yet. Decide before building the visual identity phase.

### The world

A nuclear winter. In the last great war warheads exploded in the atmosphere and the sky was covered for good: there is no sun and no moon. The sky is black, and the light of the city does not reach the clouds. The air is toxic, and so is the rain. Now and then lightning goes off inside the clouds: a patch of sky lights up behind them and shows their outline, never a bolt, and nothing in the city gets brighter except its reflection in the puddles. Rain and lightning are drawn on every quality tier but `low` (fewer streaks the lighter the tier) and do no damage: how a computer draws must not change how hard the game is.

### Scope limits (current brief)

- The weapon's base numbers are fixed; levels raise them. No crafting, inventories or weapon combinations. The shop has the only choices outside a run: hacks, RAM, and one version of each hack to take along.
- Cars explode. The blast hurts the player, enemies and other cars around.
- All eleven building models, so all 132 lots, can be brought down (see "Destructible buildings" in §6): brutalist tower (22 lots), money tower (10 lots), tower (14 lots), bank (5 lots), housing block (8 lots), police station (6 lots), building (18 lots), neon mall (9 lots), construction site (11 lots), fast food (14 lots) and grocery (15 lots).
- Bounded map. No infinite open world.

---

## 2. Destruction approach

Destructible buildings are made in **Blender** and split with **Voronoi cell fracture**:

1. An intact building is exported as `intact.glb`.
2. The `voronoi-fracture` skill (`.claude/skills/voronoi-fracture/`) splits it into irregular convex blocks. Each large block gets a solid concrete inner core so broken faces look solid. Output is `collapse.glb` (static, no animation) plus `metadata.json` with per-block dimensions and convex-hull collider hints.
   The houses of the suburb are hollow and break into flat plates instead (`art/buildings/fracture_suburb.py`, see `docs/suburb.md`); the output has the same format.
3. At runtime the Three.js scene shows the intact model. On trigger, each block becomes a dynamic Rapier rigid body with a convex-hull collider, and gravity plus an outward blast impulse collapse it.

The metadata contract is `game/public/buildings/commercial_01/metadata.json`. It uses Blender Z-up for `dimensions` and glTF Y-up for `*_gltf_yup` fields.

---

## 3. Tech stack

| Area | Choice |
|---|---|
| Language | TypeScript (strict) |
| App shell | Next.js 16.5.2 (App Router), React 19.3.1 |
| Rendering | Three.js ^0.187 (`GLTFLoader`, `OrbitControls` from `three/examples/jsm`) |
| Physics | `@dimforge/rapier3d-compat` ^0.21 (WASM, `RAPIER.init()` before use) |
| Styling | Tailwind CSS 4.3.3 (via Turbopack loader) for the HUD overlay |
| Package manager | Bun 1.3.14 (`bun.lock` is committed) |
| Linting | ESLint 10 with `eslint-config-next` |
| Tests | `bun test`, files named `*.test.ts` next to the code |
| 3D content | Blender (via MCP), glTF/GLB, Draco for some `*_optimized` files |

This Next.js version has breaking changes. Read the bundled docs in `game/node_modules/next/dist/docs/` before writing Next code.

---

## 4. Repository layout

```
CyberpunkPsychoSurvivor/
├── README.md                  This file: project overview
├── AGENTS.md                  Rules for AI agents working in this repo
├── docs/
│   ├── bestiary.md            Enemy classes, hordes, stars and levels
│   ├── implants.md            Plan for the armour, hands, dash and hook implants, by phase
│   ├── cyberpunk-features.md  Plan for money, shop, hacks and drones, by phase
│   ├── cyberpunk-progress.md  Where that plan stands
│   └── improvements.md        Code improvements backlog (analysis only, not scheduled)
├── game/                      Next.js + Three.js + Rapier app (the game)
│   ├── app/
│   │   ├── page.tsx           Home route `/`: menu over the 3D city, with "Play" (the level carousel), "Shop", "Simulator" and "Settings"
│   │   ├── layout.tsx         Root layout, Geist fonts, metadata
│   │   ├── globals.css        Global styles (Tailwind)
│   │   ├── simulation/
│   │   │   └── page.tsx       Route `/simulation`, renders the demolition simulator
│   │   ├── components/
│   │   │   └── BuildingCollapseDemo.tsx   Demolition simulator (see §5)
│   │   └── city/              Route `/city`: a closed ring of avenues, three connector streets across it, 132 building lots
│   │       ├── page.tsx
│   │       ├── CityAvenue.tsx The /city page: HUD around the game, and the development toolbar (desktop only)
│   │       ├── maps/          types.ts (what a map is: `CityMap`), index.ts and names.ts (the maps `?map=` can choose), lot.ts (a place for one building), build.ts (small builders for any street). One folder per map, which nothing but index.ts, the menu and the preload names. kerbside.ts (cars parked along a road). suburb/: index.ts, plan.ts (houses, crossings, lamps, ways on foot: pure), street.ts, asphalt.ts, neon.ts, strings.ts (bulbs over the street), parking.ts, garbage.ts (skips and piles: pure). downtown/: index.ts (the map), plan.ts (street dimensions, lot sequences, fences, roads, start, camera presets: pure), street.ts (asphalt, kerbs, median, markings, crosswalks, lamps, signals), neon.ts (light of the signs, LED lines), parking.ts (where cars stand: pure), puddles.ts (where they may lie), lights.ts (key light, coloured lights)
│   │       ├── cars/          car.ts (driving, walls, health: pure), crash.ts (two cars that hit each other: pure), motion.ts (moves them all together: pure), fleet.ts (loads, draws and moves them all), pilot.ts (the police driver: pure), driving.ts (getting in and out, chase camera), damage-fx.ts (engine smoke and flames)
│   │       ├── buildings/     building.ts (who and what is hit: pure), buildings.ts (health, fall, ruin, clearing the street), fall.ts (Rapier), fractured.ts (draws all blocks as one skinned mesh per material), dust.ts (the smoke of a demolition)
│   │       ├── cover/         probe.ts (the car between two points: pure)
│   │       ├── config/        Tuning numbers: assets.ts (building models and their footprints), menu.ts (the main menu: camera, lightning, frame rate), levels.ts (the levels "Play" offers), buildings.ts, player.ts, cars.ts, cover.ts, weapons.ts, explosions.ts, enemies.ts, helicopter.ts, drones.ts, hacks.ts, threat.ts (hordes, stars), patrols.ts (police cars), progression.ts (levels, upgrade cards), economy.ts (what a run pays, shop items and upgrades), render.ts, world.ts, music.ts (volumes)
│   │       ├── core/          Shared helpers: math, audio (one AudioContext, the music file), collision, pushback, blast (damage and shove by distance: pure), hits, target, textures, three-utils (disposeObject)
│   │       ├── air/           The attack helicopter: pilot.ts (flight, attacks, health, fall: pure), helicopter.ts (model, hitboxes, searchlight, gun, rockets, crash). The combat drones: drone-pilot.ts (the same for one drone, and what it does once hacked: pure), drones.ts
│   │       ├── hacks/         ram.ts (what loads: pure), car-hacks.ts (cars that circle: pure), aim.ts (the small target nearest to the crosshair: pure), hacks.ts (crosshair and wiring), fx.ts, sounds.ts
│   │       ├── fx/            tracers.ts (bullet tracers, weapon and enemies), impacts.ts (bullet holes and sparks), rockets.ts (missiles and grenades in flight), explosions.ts (every explosion), puffs.ts (smoke and flame puffs), smoke.ts (the smoke cards of a demolition)
│   │       ├── player/        player.ts (health, damage, death), stats.ts (level to attributes: pure), input.ts (keys, mouse, pointer lock), movement.ts (walking + collision), stance.ts (crouching: pure), jump.ts (height of the super jump, landing on cars: pure), jump-fx.ts (its sparks and sounds), surf.ts (standing on a car that drives: pure), dash.ts (the dash: pure), double-tap.ts (run pressed twice: pure), dash-sound.ts, hook.ts (the grapple hook: what it takes and what it does there), grapple.ts (its pull: pure), hook-fx.ts, optics.ts (the falcon eyes: who shines and who he turns to), lock.ts (that choice and the turn: pure)
│   │       ├── game/          game.ts (scene, loop, wiring), menu-scene.ts (the empty city behind the main menu), preload.ts (what the menu downloads ahead), director.ts (hordes and stars: pure), places.ts (how many of each tier may be alive: pure), progression.ts (XP and levels: pure), earnings.ts (money of a run: pure), profile.ts (money, bought items, RAM levels and picked versions, kept in the browser), upgrades.ts (the cards on offer: pure), draw.ts (the weighted draw of the weapon on offer: pure), hud-store.ts, debug.ts (`window.__avenue`, dev builds only)
│   │       ├── world/         renderer.ts (post-processing), grade.ts, outline.ts, lighting.ts, neon.ts (glowing lines, environment map, pooled lamp lights), puddles.ts, haze.ts (lamp halos and coloured mist), rain.ts (streaks and splashes, not on `low`), storm.ts (when lightning goes off: pure), lightning.ts (the light behind the clouds), weather-sounds.ts, pavement.ts (the concrete slabs of the sidewalks), lots.ts (places the building GLBs)
│   │       ├── hud/           Hud.tsx: crosshair, hit marker, hurt flash, ammo counter, health and XP bars, threat stars, death screen, scope. WeaponBar.tsx: weapon selector. UpgradeMenu.tsx: level-up cards. WinMenu.tsx: flee or fight after winning a map. Badge.tsx: the badge of a map. MenuBackdrop.tsx: the picture and the 3D city behind the main menu. LevelMenu.tsx: "Play" and the level carousel. Cutscene.tsx: the video that opens a level. Preload.tsx: downloads the game from the menu. ShopMenu.tsx: the shop
│   │       ├── weapons/       weapon.ts (ammo, reload, aim, hitscan), loadout.ts (the four slots: pure), viewmodel.ts (procedural animation, flash), hands.ts (hands on the weapon), types.ts, sounds.ts
│   │       └── enemies/       types.ts (enemy type as data), enemy.ts (state + rules), brain.ts (decisions), fire-turns.ts (who may shoot: pure), reposition.ts (moves him when his own car blocks the shot: pure), nav.ts (road graph, path and line of sight: pure), view.ts (model, animation, hitboxes), squad.ts (everybody on the street: spawn, shooting, bodies, moving those left behind), spawn.ts (where a spawn lands: pure), load-skinned.ts
│   └── public/
│       ├── 3D/                GLBs for the city, weapon and enemy (see §6)
│       ├── buildings/commercial_01/   Fractured demo building (intact, collapse, metadata)
│       ├── music/             One track per map (`CityMap.music`), and metadata.json: author, source and licence of each
│       └── draco/             Draco decoder used by `*_optimized` GLBs
└── .claude/
    ├── launch.json            Dev-server config for the Claude Code preview
    └── skills/                Blender and art-direction skill library for agents (git-ignored)
```

---

## 5. Prototype 1: building demolition

Route `/simulation`, opened from the **Simulator** button on the home menu.

`game/app/components/BuildingCollapseDemo.tsx` (client component) is the simulator.

What it does:

- Builds a dark cyberpunk scene: fog, a grid floor, procedural neon towers as backdrop, magenta and cyan point lights, ACES tone mapping and PCF soft shadows.
- Loads `metadata.json`, `intact.glb` and `collapse.glb` in parallel with Rapier initialisation.
- Shows the intact building. Clicking **DEMOLISH BUILDING** runs the collapse:
  - Each block becomes a dynamic Rapier body with a convex hull from its mesh vertices. Hulls are shrunk to 0.995 so neighbouring cells do not start overlapping.
  - Each block gets a deterministic outward and downward impulse (`mulberry32` seeded per block), so every run looks the same.
  - Ground is a fixed 340 m cuboid. Fixed 60 Hz physics step, at most 3 sub-steps per frame.
  - Charges run up the walls for 0.55 s first; their smoke hides the swap from the intact to the fractured model. A ground cloud, dust around falling blocks and dust at hard impacts follow, with a camera shake.
  - The smoke is fake and cheap (`app/city/fx/smoke.ts`): at most 190 camera-facing cards with one small baked texture, one draw call, no lights.
- The collapse ends when blocks settle, or after 12 s. Phase then becomes `ruins`. **REBUILD** resets the intact building.
- Phases: `loading → intact → collapsing → ruins`, plus `error`.
- OrbitControls for mouse orbit and zoom.
- Debug hook: `window.__collapseDemo` exposes `trigger()`, `reset()` and `getStats()` for automated checks.

It has no player, enemies or weapons. The physics (`fall.ts`), the dust (`dust.ts`) and the smoke (`smoke.ts`) are the ones of `/city`.

---

## 6. City assets

All city GLBs live in `game/public/3D/`. Units are meters, with Y up.

Every city GLB carries a big `Ground_Plane` slab (90–200 m) that is **not** part of the building. The table gives the **real** footprint with the slab stripped (front is +Z in every model). The footprints used by the game are in `ASSETS` in `game/app/city/config/assets.ts`.

| File | Real W × H × D (m) | Role in city |
|---|---|---|
| `cyberpunk_grocery_v2.glb` | 27 × 10 × 17 | Corner shop |
| `cyberpunk_building_v2.glb` | 16 × 24.7 × 14 | Mid-rise infill |
| `building_under_construction.glb` | 35.6 × 19.7 × 22 | Set dressing |
| `future_fastfood.glb` | 19.8 × 11.9 × 14.1 | Street POI |
| `cyberpunk_bank_v2.glb` | 60.4 × 56 × 44.7 | Civic landmark |
| `soviet_u_block_optimized.glb` | 85.3 × 39.7 × 29.8 | Perimeter block, courtyard opens to the front (Draco) |
| `cyberpunk_tower.glb` | 31.2 × 86.4 × 29.7 | Tower |
| `cyberpunk_money_tower_v2.glb` | 29.7 × 148 × 22.3 | Downtown skyscraper. The ground slab is merged into its `Props` mesh, so the city cuts it at load (`trimBelow`). The entrance (`SM_MoneyTower_Door`) is made by `art/buildings/money_tower_door.py` |
| `cyberpunk_brutalist_tower.glb` | 17.4 × 48.6 × 13.1 | Slim tower. The entrance (`Tower_Door`) is made by `art/buildings/brutalist_door.py` |
| `future_police_station.glb` | 46.6 × 35.1 × 25.2 | Police station |
| `neon_grocery.glb` | 49.9 × 26 × 30.6 | Neon mall, placed at scale 1.0 |
| `desert/ruin_*.glb` | 15 to 92 × 8 to 52 × 10 to 43 | Nine ruins, cut from copies of `public/buildings/*/collapse.glb` by `art/desert/build_ruins.py`, which also prints their entry for `config/assets.ts`. Vertex colours only, no textures. The lowest 4 m (`buried`) belong under the sand |
| `desert/urubu_01.glb`, `urubu_02.glb` | 0.92 × 1.78 × 2.15 | A gangster on a motorcycle, one mesh, about 16,000 triangles (`art/desert/ride.py`). Motorcycle: "Moto 004" by Nive, CC-BY-4.0, source <https://sketchfab.com/3d-models/moto-004-1373e62f97004a949fea427ba58ecba6>; credit required |
| `desert/player_rider.glb` | 0.89 × 1.43 × 1.51 | The player in hood and long coat as he sits on a motorcycle of the Urubus, without the motorcycle, about 14,300 triangles (`art/desert/player_rider.py`). Same place as the riders in `urubu_0*.glb`; shape keys `wind` (0 to 1) and `lean` (-1 to 1, plus is his left), which `machines/bikes.ts` moves. Legs and hands: "Gangster 2255" by 00amza, CC-BY-4.0, see Enemies; credit required |
| `desert/robot.glb` | 1.44 × 1.9 × 1.92 | The robot of the desert (second star): two tracks and a turret with two machine guns. `crawler` in `art/desert/build_robots.py`, about 3,200 triangles, vertex colours only. Nodes: Body, Turret |
| `desert/boss.glb` | 15.3 × 10.45 × 18.36 | The boss of the desert: a hacked bulldozer (`machines/boss.ts`). `monster` in the same script, about 16,000 triangles, vertex colours only. Nodes: Body, Blade, Turret_L, Turret_R, Turret_Top. Wheels, bonnet and cab are parts of "DT75_Kazah" by T 150, CC-BY-4.0, source <https://sketchfab.com/3d-models/dt75-kazah-7a1bd9ab6cbb4656a05a90234d2724e6>; credit required |
| `suburb/skip_01.glb`, `pile_01.glb` | 4.9 × 2.4 × 3.2, 2.7 × 1.8 × 1.4 | The garbage of the suburb, baked by the same script |
| `suburb/*.glb` | 5 to 14 × 6 to 12 × 10 to 15 | The three houses, the market and the workshop of the suburb, and the mansion of its drug boss (31 × 14 × 29). Baked by `art/buildings/export_suburb.py`; no ground slab, but walls that reach 0.2 m below the floor |
| `viewmodel/*.glb`, `*.svg` | — | First-person hand, weapons and their icons, built by `art/viewmodel/build_viewmodel.py` (see Weapons below) |
| `cars/porsche_panamera.glb` | 2.13 × 1.43 × 5.03 | Parked and driven car (see Cars below) |
| `cars/porsche_panamera_wreck.glb` | 3.5 × 1.6 × 5.3 | Burnt-out wreck with flames, made from the car by `art/cars/build_wreck.py` |
| `cars/old_car_01.glb` | 1.79 × 1.92 × 4.41 | Old sedan of the suburb, our own (`art/props/suburb_cars.py`, baked by `art/buildings/export_suburb.py`). Parked and driven |
| `cars/old_car_01_wreck.glb` | 3.6 × 1.6 × 5.5 | Its wreck, made by `art/cars/build_wreck.py` |
| `cars/old_truck_01.glb` | 2.16 × 2.03 × 4.97 | Old pickup of the suburb, made the same way |
| `cars/old_truck_01_wreck.glb` | 3.7 × 2.0 × 5.0 | Its wreck |
| `cars/old_*_<colour>.webp` | | The other colours of the two: they replace the texture of `Body` |
| `cars/police_car.glb` | 2.37 × 1.80 × 5.69 | Police sedan as downloaded: front at +X, one mesh. Source, not loaded by the game |
| `cars/ford_ranger_raptor_police.glb` | 2.17 × 1.97 × 5.36 at scale 0.0259 | Police pickup as downloaded: not in metres, one mesh. Source, not loaded by the game |
| `cars/police_car_rigged.glb`, `cars/ford_ranger_raptor_police_rigged.glb` | 2.37 × 1.80 × 5.69, 2.18 × 1.97 × 5.36 | What the game drives: metres, front +Z, origin on the ground, wheels as separate nodes. Made by `art/cars/rig_police.py` |
| `cars/police_car_wreck.glb` | 3.9 × 2.0 × 5.5 | Its wreck, same script. In metres, front +Z, origin on the ground |
| `cars/ford_ranger_raptor_police_wreck.glb` | 3.7 × 2.1 × 5.5 | Its wreck, same script. In metres, front +Z, origin on the ground |
| `police_1.glb` | — | Police officer as downloaded, skinned. Source, not loaded by the game |
| `helicopter.glb` | 10.6 × 4.1 × 11.6 | Attack helicopter, front +Z, rotors as separate nodes. Built from scratch by `art/helicopter/build_helicopter.py` |
| `drone.glb` | 0.9 × 0.4 × 0.9 | Combat drone, front +Z, rotors as separate nodes. Built from scratch by `art/drone/build_drone.py` |
| `enemies/*.glb` | — | The other four enemy classes, skinned and armed, built by `art/soldiers/build_soldier.py`; they then get their gas masks from `art/masks/fit_mask.py`. `officer.glb` is `police_1.glb` with a mask, by `art/masks/fit_officer.py` (see Enemies below) |

Notes:

- `commercial_01` (Voronoi demo, in `game/public/buildings/commercial_01/`) is built from `cyberpunk_brutalist_tower.glb`.
- `money_tower/collapse.glb`, `tower/collapse.glb`, `bank/collapse.glb`, `soviet/collapse.glb`, `police/collapse.glb`, `building/collapse.glb`, `neon_mall/collapse.glb`, `construction/collapse.glb`, `fastfood/collapse.glb` and `grocery/collapse.glb` (in `game/public/buildings/`) are the city models broken into blocks by `art/buildings/fracture_city.py`: much simpler, with the lights out: little more than walls and windows, because the smoke hides the swap. A new one is an entry in its `MODELS`.
- `*_optimized` files need a `DRACOLoader`. Without one the scene loads empty and fails silently.
- Older variants (v1 of the bank, building, grocery and money tower, plus the heavy `soviet_u_block.glb`) were removed because the game uses the files above.

### Scale and layout rules

- 1 Three.js unit = 1 m.
- Standard street 14 m curb to curb. Alley 6 m. Avenue 24 m kerb to kerb, connector 16 m, avenues 160 m apart (see `app/city/maps/downtown/plan.ts`).
- Player eye height 1.70 m. Door 2.10 m. Lane 3.2–3.6 m. Sidewalk 3–5 m.

---

## 7. Prototype 2: first-person avenue (`/city`)

**Play** on the home menu opens a carousel of the levels in `config/levels.ts` (`hud/LevelMenu.tsx`: arrows, arrow keys or a swipe); with only one level in the list it starts at once. A level is locked until he has the badge of the one before it (`lockedBy`), except while `ALL_LEVELS_OPEN` in the same file is true (for testing, turn it off before a release); for development its address opens it anyway (`/city?map=suburb&mode=fps`). Each level opens with a video (`cutscene` in `config/levels.ts`, files in `public/cutscenes/`, kept by the browser for a year, so a changed video needs a new number in its name; the menu downloads those of the open levels ahead, `hud/Cutscene.tsx`) that plays while the map loads, in place of a loading screen; once it has loaded, Space or the Skip button end it. It plays every time he enters the level, not on Restart, and only with `mode=fps`. The game draws nothing behind it (`setCovered`). Opened from its address, without a click, the browser only allows it muted: a button turns the sound on. This section is about downtown (`/city?mode=fps`). Two parallel avenues (A1 at z = 0, A2 at z = 160), joined at both ends by side avenues (x = -440 and 440) through 90 degree bends, so the avenues are one closed ring; three connector streets between them (x = -220, 0, 220), a dead-end stub north of A1 at x = 0 (the only dead end), and 132 lots filled with the GLBs above. There are no invisible walls: buildings and the fences between them close the map (`plan.test.ts` checks that it is tight). A fence between two buildings is drawn further back, where their walls are (`drawn` in `plan.ts`), but stops people on the building line, like the buildings beside it. A new or changed model needs its `wall` measures in `ASSETS`. Kerbs, medians and lane lines are round in the bends; buildings, fences and collision keep the square corner.

### Music

One track per map, named by `CityMap.music` and played by `loopFile` in `core/audio.ts`; volumes in `config/music.ts`. It starts when he first takes control, after the cutscene, loops, and gets softer in the pause, the level-up menu and at the end of a run. A hidden tab stops it.

**Settings** has a volume for the music, which the cutscenes follow, and one for the effects, which is every other sound: `core/audio.ts` sends everything through one of two channels. Both are saved in the browser (`game/settings.ts`). At 0% the music is not even downloaded.

`art/music/compress.sh` makes the files (AAC, 96 kbit/s, all at -14 LUFS) from the downloads in `art/music/originals/`, which are not in git.

All three are by Anttu Janhunen ("Anders"), <https://soundcloud.com/anttu-janhunen>; credit required. Details in `public/music/metadata.json`.

| Map | Track | Licence on SoundCloud |
|---|---|---|
| Downtown | [Into World Unknown](https://soundcloud.com/anttu-janhunen/into-world-unknown-royalty-free) | CC BY-NC-SA: not for commercial use |
| Suburb | [Sixth Mass Extinction](https://soundcloud.com/anttu-janhunen/sixth-mass-extinction-royalty-free) | CC BY-NC-SA: not for commercial use |
| Desert | [Path of Stars](https://soundcloud.com/anttu-janhunen/anders-path-of-stars) | All rights reserved; his profile says his music is "always FREE to use". Ask him before a release |

### Weapons

`game/app/city/weapons/` (`weapon.ts` rules, `viewmodel.ts` animation, `hands.ts`, `sounds.ts`), used by `game/app/city/game/game.ts` in FPS mode. Models: `game/public/3D/viewmodel/`, one rigged hand (mirrored for the left), and one GLB plus one SVG icon per weapon. Rules for a new one: [docs/viewmodel.md](docs/viewmodel.md). The weapons are our own design; the hand under the glove is cut from "Gangster 2255" by 00amza, CC-BY-4.0 (the body of the gangsters, see Enemies below); credit required.

- Ten weapons, fixed stats in `WEAPONS` (`config/weapons.ts`): pistol, dual pistols, revolver, SMG, rifle, machine gun, shotgun, sniper, grenade launcher, missile launcher. A run starts with the pistol alone; the others come from upgrade cards, up to four carried (`WEAPON_LIMIT`). Among the pistols (dual, pistol, revolver) and among the automatics (SMG, machine gun, rifle), more damage per bullet means a slower gun. **Their numbers are a first guess**, made weaker once after playing.
- Selector at the bottom centre (`hud/WeaponBar.tsx`): four slots, the free ones empty; keys `1` to `4`, mouse wheel, or a tap (on touch it is small and at the very bottom, beside Run, away from the move thumb; hidden while paused). Changing weapon cancels a reload; every weapon keeps its own magazine, with infinite reserve.
- Hold left click to fire, hold right click to aim (dual pistols cannot; the sniper shows a scope), `R` reloads, an empty click reloads by itself.
- Bullets are hitscan. Each can stray by `spread`, less when aiming; the shotgun fires nine. The two launchers fire a projectile (`fx/rockets.ts`) that explodes on whatever it touches.
- Explosions: cars, grenades and missiles share one (`fx/explosions.ts`), each with its numbers in `EXPLOSIONS` (`config/explosions.ts`): radius, damage, push, and the damage and push for the player. A new kind is a new entry there and a call to `weapon.explode(at, kind)`. Damage and push fall to 30% at the edge, and walls do not stop them; what a missile or grenade flies into takes all the damage, so a missile blows up a car wherever it hits (the police pickup needs two). Every enemy in the radius falls away from the centre, dead or not, and slides (at the centre 5 m for a car or missile, 3.7 m for a grenade); a survivor gets up like one who was run over. The launchers do not hurt the player but shove him a little. Bodies already dead and cars are not shoved.
- Player levels raise the damage and the reload speed of whatever weapon is held, up to twice both at level 50 (`weaponAt` in `player/stats.ts`). The magazine and the rate of fire belong to the weapon and never change.
- The viewmodel has its own scene, drawn as a second pass with the depth cleared, so it never clips into walls and is not fogged. Animations are procedural: recoil, reload dip, walk bob, mouse sway, draw-in.
- After each shot the left hand pumps the shotgun and a red shell flies out (`pump.ts`). It ends before the next shot and changes no numbers.
- Effects: muzzle flash and light, moving tracer, bullet-hole decals (pool of 40), sparks, explosions, synthesised sounds (WebAudio, no sound files).
- The lamp light-shaft cones and ground glows are not solid: their `raycast` is a no-op. `weapon.lastHit()` returns the latest hit. Test hook: `window.__avenue.weapon` (`give("rifle")` adds it, `give("sniper", 3)` puts it in the last slot in place of what is there, `select("pistol")`, `cycle(1)`).
- Rays against everything solid (bullets, what enemies see) go through `core/ray-tree.ts`: `hits.addSolid` sorts the triangles of each big mesh into a tree once, and a ray gives its nearest hit only. Without it one shot in the suburb took 2 to 10 ms on a desktop, and the game stuttered whenever somebody fired. A solid must not change its geometry afterwards.
- The suburb has one big baked texture per model. `Quality.textureScale` halves them on `low` and `medium` (262 MB of textures on `medium` became 103), and `detail` in `config/assets.ts` drops the grilles and railings of the low houses at half of `lodDistance`.

### Cars

`game/app/city/cars/`, numbers in `config/cars.ts`. Model: `game/public/3D/cars/porsche_panamera.glb` ("Porsche Panamera | Low Poly Stylized" by kulonee, CC-BY-4.0, source <https://sketchfab.com/3d-models/porsche-panamera-low-poly-stylized-f38a3a838e134e5981dea90f235be6c2>; credit required). The police cars are also CC-BY-4.0, credit required: "POLICE CAR - LOW POLY" by Jasmin Daniel (<https://sketchfab.com/3d-models/police-car-low-poly-0f5b12ea1f474887b9664fd7a171c17a>) and "2019 Ford Ranger Raptor POLICE (Cities Skylines)" by TSB3DMODELS (<https://sketchfab.com/3d-models/2019-ford-ranger-raptor-police-cities-skylines-47ce3eac47524efc85363cca7513751a>).

- 86 cars are parked along the straight kerbs of downtown, always in the same places (`PARKING.seed`). Each map says which types stand where (`CityMap.parkedCars`): the suburb has 12 old cars, 6 old trucks (`OLD_CAR`, `OLD_TRUCK`, in three colours, with and without a load) and two sports cars. The only moving traffic is the police (below). A new run puts them back, repaired.
- `E` (Hack on touch) hacks the car under the crosshair, up to 40 m away, for a player who bought the hack (`hacks/`, numbers in `config/hacks.ts`). It loads for 3 s, one second per RAM, while he does what he likes; then the car drives in anticlockwise circles for 3 s and runs people over, with the kills counted for him. A second hack can load only if it fits in the RAM that is free.
- With the drone hack the same key takes a drone near the crosshair (3°), before any car behind it. It falls and explodes, and pays as a kill; one shot down while the hack loads cancels it.
- Each hack has versions, one of each taken into a run (`CAR_HACKS`, `DRONE_HACKS`). Car: Longer circles 4 s (4 RAM), Explosive blinks faster and faster and explodes after 3 s (5 RAM). Drone: Kamikaze dives at the nearest enemy (3 RAM), Ally shoots at enemies for 3 s and then dives (5 RAM). With no enemy in sight within 32 m the drone falls.
- `F` next to a car steals it, `F` again gets out (the car rolls to a stop). W/S accelerate, brake and reverse, A/D steer, Space is the handbrake. On touch: a Steal / Exit button, the stick only steers (left and right), and the Gas and Reverse buttons at the bottom right drive while held (Reverse brakes first, and wins over Gas); there is no handbrake.
- Driving is seen from high behind the car (`CHASE_CAMERA`); the mouse looks to the sides. The player cannot shoot from a car.
- The physics is an arcade model in `car.ts`, without Rapier: buildings, fences and lamp and signal posts stop it. `motion.ts` moves all the cars together in steps of 1/60 s: they drive, then hit each other, then come out of the walls.
- Crashes (`crash.ts`, numbers in `CRASH`): two cars that touch share the blow by their mass. Parked cars and wrecks are shoved and can hit the next one. A hit away from the middle also spins both, and from 11 km/h they slide with little grip for 0.8 s, so the car is thrown off its line.
- Crash damage grows with the square of the speed they ran into each other at, the same for both cars, from 14 km/h: 50 at 36 km/h, 200 at 72, 578 at top speed. A wall does the same to one car, but only the speed straight into it counts, so scraping along does little.
- A crash also hurts the player at the wheel, less his armor, from 29 km/h: 6 at 36 km/h, 24 at 72, 69 at top speed (`player.hurt`). If it breaks the car, the explosion kills him. On foot, a car only pushes him.
- Running enemies over (`CARS.runOver`): below 18 km/h the car only pushes them aside. From there on they lose health with the square of the speed; a kill gives XP. At full health and without the five-star bonus an officer dies at 32 km/h, a trooper at 44, a riot at 59, a tactical at 80 and a soldier at 108. Dead or not, he is shoved ahead of the car, a bit faster than it goes, and falls on his back in 0.22 s, away from it; the car does not pass through him while he falls. A survivor starts to get up after 3 s (`knockdown` in `config/enemies.ts`) and goes on. While he lies there bullets hurt him but cars drive over him. Any moving car counts, also one the player has just left, but not one that he walks into from the side.
- The shove is `Pushback` (`core/pushback.ts`): `enemy.push.add(vx, vz)` moves an enemy who is standing, down or dead, and `enemy.knockDown(vx, vz)` also throws him over. Walls and standing cars stop it. Cars and explosions use it; the player has one too (`movement.shove`).
- Health: 800, on a bar over the player's while driving, next to a car, and for 3 s after shooting one. The player's bullets and blasts hurt any car. While he drives, enemies shoot at the car and it takes all the damage of the bullets for him. At 0 it explodes.
- On touch, health, XP, the car's health and its speed are small rows beside the pause button at the top left (`TouchStatus` in `hud/Hud.tsx`), hidden while paused. The threat stars are at the top right with a small ammo counter under them (`TouchCorner`).
- On touch, turning the phone to landscape enters fullscreen and turning it upright pauses and leaves it (`core/landscape.ts`). If the browser refuses it on the turn, the tap that starts or resumes play asks again. Tapping the rotate screen also locks landscape, for phones with auto-rotate off; then fullscreen is left with the system gesture. iPhone Safari has no fullscreen for pages.
- Damage shows on the engine (`CARS.smoke`): smoke from 70% of the health, thicker and darker as it drops, and flames from 25%: the sign to get out.
- Explosion (`EXPLOSIONS.car`): 8 m, through walls like a rocket. At the centre 250 on enemies (kills give XP) and other cars, which can blow up in turn, and 120 on the player on foot, who is shoved up to 3 m; 30% of that at the edge. Inside the car he dies, whatever his armor. After such a death the world goes on for 1.5 s before the death screen.
- The car is then replaced by its wreck, which burns and smokes until the next run. The wreck's loose door and wheel lie outside the collision box.
- Cars and wrecks stop enemy bullets without taking damage from them (see Cover). They do not block the enemies' view: these still know where the player is.
- Drawing: one InstancedMesh per part for all cars of a type, filled every frame with the cars in view.

### Destructible buildings

All eleven models: the brutalist tower, the money tower, the tower, the bank, the housing block, the police station, the building, the neon mall, the construction site, the fast food and the grocery. Numbers in `config/buildings.ts`; everything else in `buildings/`.

- Health 2700 for all: the third missile (960 each), the last of a magazine, brings one down (from level 21 the player's damage makes it two). Explosions do all their damage, measured from the nearest wall; bullets 10%; a car that runs into it as much as the car itself loses (200 at 72 km/h, 578 at top speed). The building the player hit last shows its health for 3 s.
- At 0, charges run up the walls for 0.9 s and their smoke hides the swap to the fractured model. Then 24 (building), 30 (construction site), 33 (fast food), 36 (police station), 36 (grocery), 37 (brutalist), 48 (tower), 48 (neon mall), 52 (housing block), 55 (money tower) or 59 (bank) Rapier bodies fall, at most 16 s. A taller or wider building gets bigger smoke cards, not more of them. No more than two buildings come down at once; the next ones wait.
- The buildings around it hold the blocks, as smooth walls without a roof. Blocks have little grip on each other: with more, the middle of the tower stays standing. The bank, the housing block, the police station, the building, the neon mall, the construction site, the fast food and the grocery are too wide or too low to topple: their blocks collide as if they were 30% smaller (`room`; 50% for the ones of a single floor, which would keep their height), so they cave in, and are thrown harder.
- A falling block kills enemies under it (with XP), wrecks parked cars, takes 70% of the health of the car the player drives, and on foot 70% of his full health, once per building, and shoves him out.
- Blocks that lie on a street stop people and cars. 10 s after the fall they sink into the ground. The ruin on the lot stays, and the lot stays closed, so the enemies' road graph does not change.
- A new run makes every building whole again.
- The smoke takes the ink of the outline pass off what it hides (`userData.ink` in `world/outline.ts`).
- If the fractured model fails to load, the city works with static buildings.
- To try it from the console: `__avenue.weapon.give("launcher")` gives the missile launcher, `__avenue.buildings.demolish(__avenue.buildings.list()[0].lot)` brings a building down.
- Not yet: sound of its own, more threat for a demolition, damage to parts of a facade.

### Cover

Numbers in `config/cover.ts` and `PLAYER.crouch`.

- `cover/probe.ts` (pure) finds the first car between two points, against the boxes of its hitbox, so a line can pass over the bonnet. Enemies, the helicopter and the player share it. The car the player drives is left out: bullets for him are meant for it.
- Crouching (`player/stance.ts`, pure): `C` or the Crouch button, on and off. The eye goes from 1.70 to 0.95 m, and the point enemies aim at goes down with it, below a bonnet. He walks at half speed; starting to run gets him up.
- Aiming while crouched keeps him down, unless a car is within 1.5 m along his view: then he gets up to shoot over it and goes back down when he lets go of the aim. The roof of the pickup is too high to shoot over even standing.

### Dash

`player/dash.ts` (pure). Numbers in `PLAYER.dash` and `DASH_FX`. Bought in the shop ($700).

- `Shift` twice within 0.3 s, or the Run button twice, on foot: 6 m in 0.2 s the way he looks, on the ground, in the air or off a car. Ready again after 3 s; a bar on the HUD shows it.
- Nothing hurts him on the way (`Player.invulnerable`). He passes through people. Walls and fences stop him, and so does a car he is not above.
- A light blur towards the edges in the last pass over the picture (`world/grade.ts`), on `high` and `max`. The other tiers have no such pass: the view gets 9 degrees wider instead.

### Falcon eyed

`player/optics.ts` and `player/lock.ts` (pure). Numbers in `PLAYER.eyes` and `EYES_FX`. A passive implant with three levels ($400, $800, $1600), each adding to the one before.

1. While he holds aim, enemies, drones and the helicopter shine red (`core/highlight.ts`; not through walls, not the dead). On `high` and `max` the rest of the picture goes dark and grey (`world/grade.ts`).
2. Aim pressed twice within 0.3 s (right button, or the Aim button, which then stays on) turns his view in 0.12 s to the enemy closest to the crosshair, up to 15 degrees off it: the chest, the middle of a drone, the cabin of the helicopter. Then it lets go.
3. The same, to the head or the tail rotor (double damage). When that is hidden it takes the body.

People and drones up to 60 m away, the helicopter up to 75 m. Whoever lies on the ground or is behind a wall or a car does not count. Ready again after 6 s, shown on the HUD; with nobody there nothing is spent.

### The suburb

`/city?map=suburb&mode=fps`, the second level of the menu. Two parallel streets, 260 m long and 43 m apart, joined at both ends by a street, so that cars can go around, and by four lanes through the block between them. Two rows of houses along each side, with roofs to run over. There is one market (Zé's), one workshop (Tonho's) and one grocery with neon; everything else along the streets is one of three houses, repeated. The grocery and the housing block are models of downtown. The house of the drug boss closes the west end, behind a forecourt with an open gate.

- House 01 has its roof at 3.5 m, house 02, the market and the workshop at 6.5 m, house 03 at 9.6 m; 2 to 5 m apart in a row. The super jump reaches the ones of one floor from the street and gets one floor higher from roof to roof, so a house of two floors always has a lower one beside it, and house 03 one of two floors. House 03 and the grocery are deeper than a row and take the place of a house in both (`DEEP` in `plan.ts`).
- The housing block closes the east end, the house of the drug boss the west end: two wings of 3.5 m, a roof at 6.5 m with a pool, and a third floor of 9.6 m. A concrete wall goes around everything; he does not get over it.
- Skips and piles of garbage (`maps/suburb/garbage.ts`, `CityMap.props`) are cover on the streets: solid, not breakable, and low enough to stand on with the super jump. An enemy who loses sight of the player behind one walks around it.
- Buildings with a model are lots, as downtown, but open ones (`CityMap.openLots`): people get as far as the walls and onto flat roofs, which are listed by hand in `ASSETS.solids`. The first of them are the walls. A porch or an open shop counts as wall. The roof of the grocery is 4.2 m high with a wall of 1.6 m around it, so it is reached from a neighbour; enemies climb it too, and jump over the wall to get down. The yard of the housing block can be entered; its roofs, 28 m and more, cannot be reached.
- A grocery that comes down (2700 health, as downtown) does the same to whoever is on it as a house, and leaves 2.4 m to stand on. The ruin of the housing block closes its whole lot.
- Without the super jump a house is a wall, and the map is flat. The grapple hook does not hold on to houses.
- Steps of up to 0.6 m between roofs need no jump. No damage from a fall.
- The street has all the effects of downtown, in worn amber, green and red: lamps (three of them faulty, `world/lamps.ts`), coloured light at the fronts, mist in one dusty amber (`CityMap.mist`: the street is so long and straight that mist in the colour of each light piled up into a rainbow at its end), kerb LEDs, strings of bulbs, crossings with beacons, worn wet asphalt, parked cars. No traffic.
- Enemies from the third star on (`EnemyType.leap`) have the super jump: they climb after him and jump from roof to roof (`enemies/roofs.ts`, pure). There is no warning. The weaker ones surround the house and shoot from below as soon as they see him. When he goes down, so do they.
- Sight, drones, rockets, falling bodies and spawning know the height of a roof (`Rect.top`). On a map without such roofs none of this changes anything.
- People on foot have ways the cars do not: yards, back lanes and alleys (`CityMap.footNav`).
- Houses can be brought down: 900 health for a house, 1800 for the market and the workshop, 2700 for the grocery, the housing block and the mansion, which is one, two and three missiles. The broken versions are in `DESTRUCTIBLE` (`config/buildings.ts`). Enemies on the roof die. The player has the 0.9 s of the charges to jump off, or he loses 50% of his full health, and with a chance of 35% he is buried: another 70%. What is left is 0.9 m high and can be walked over with a jump.

**Every map needs all of this before it counts as done:** lamps with cones and light on the ground, coloured light, mist, glow, LEDs, wet street with reflections, rain and storm, shadows. Check it next to downtown in all four quality tiers, and measure that it is not slower.

### The desert

`/city?map=desert&mode=fps`, the third level, in development: one new kind of enemy per star: Urubus on motorcycles, robots, combat drones, hordes of gangsters, the boss. Lore and rules: `docs/desert.md`. 900 × 700 m of dunes with eleven groups of ruins, inside a line of posts.

- **Hills.** `core/ground.ts` answers how high the ground is anywhere, 0 on the other maps. `CityMap.ground` sets it. Whatever stands on, aims over or lights the ground asks `groundAt`; `hasLineOfSight` with both heights also stops at a hill. New code must not take 0 for the ground.
- **Dunes** (`maps/desert/dunes.ts`, pure): one function, stored on a 3 m grid and read as the same triangles that are drawn, so feet stand on what one sees. `terrain.ts` draws them in pieces of 96 m with three levels of detail; bullets march along the height instead of testing triangles.
- **The city on the horizon** (`maps/desert/skyline.ts`): about a thousand boxes up to 2.2 km high, 2 to 6 km away, in one draw call, with windows drawn by the shader, plus one dome for the glow. It ignores the view distance and the fog, so every quality tier sees all of it.
- **Air:** `CityMap.sky` and `keyLight` colour it, `CityMap.sand` blows sand and wind instead of rain (`RENDER.sand`, same shader as the rain). No puddles.
- **The Urubus** who attack are in `machines/riders.ts`. The packs in `maps/desert/riders.ts` only circle outside the line, to be looked at.

### Grapple hook

`player/hook.ts` and `player/grapple.ts` (pure). Numbers in `PLAYER.hook` and `HOOK_FX`. Bought in the shop ($900), needs the super jump.

- `Space` or the same button (it says Grab) in the air. It takes who is closest to the crosshair, or the car under it, from 3 to 25 m away with no building or fence in between; an amber mark shows it. With no target it only clicks. Ready again after 4 s; a bar on the HUD shows it.
- It pulls him at 30 m/s for 1 s at most and follows a target that moves. Walls and fences stop him at any height, and then the cable lets go. A dash cuts it. He can be hit on the way.
- A person: 60 damage, and he and everybody within 2 m of him fall. A car: he stands on its roof, and surfs if it moves. A drone: it breaks, and he is thrown up, out of its explosion. Not the helicopter.

### Super jump

`player/jump.ts` (pure) and `player/movement.ts`. Numbers in `PLAYER.jump`. There is no jump without it: it is bought in the shop ($600), works by itself and takes no RAM.

- `Space` or the Jump button, on foot: always 4 m high, 1.4 s in the air, about 6 m far at a walk and 11 m running. In the air he can change his way only slowly. No second jump, no damage from a fall.
- He passes over cars and people, and can land and stand on a car. One that drives takes him along (`player/surf.ts`, pure): he keeps his place on it, his view turns with it (a circling car sweeps his gun around), and a jump keeps its speed. While it moves at 2 m/s or more, only 5% of the shots that would hit him standing still do (`PLAYER.surf`); explosions still hurt him. Walls and fences stop him at any height, so nobody leaves the streets downtown. Only a wall with a roof (`Rect.top` in `core/collision.ts`, the houses of the suburb) lets him on once he can reach it.
- Enemies aim at where he is, also in the air, and hit him as often as on the ground: the protection of surfing ends when he leaves the car.
- An enemy with a car within 1.5 m of him in his line of fire holds his fire and moves to the nearest place around that car with a clear line (`enemies/reposition.ts`, one per enemy, owned by the squad). With no such place he walks at the player. A car farther away is the player's cover: he keeps shooting at it.
- The player's own bullets still damage the car he hides behind. Explosions go through cars.
- Enemies do not flank a player who stays in cover yet (`docs/improvements.md`, section 14).

### Police cars

`game/patrols.ts` (brings them, lets the crew out, takes them away), `cars/pilot.ts` (drives) and `game/director.ts` (when). Numbers in `config/patrols.ts`.

- From two stars on, a car with a crew of 3 comes every 30-40 s: the sedan with 2-3 stars, the pickup (1200 health) with 4-5. The crew is drawn from the star's places without the weakest class (in the suburb without the gangs, so there the first car comes with the third star) and comes on top of the star's limit, also on a full street. They count from inside the car on: nobody else comes until the street is below the limit again.
- It starts on the player's road, 115-190 m ahead of him or 70-140 m behind and out of his sight, and drives down the right-hand lane at 68 km/h. 30 m before him it pulls the handbrake and turns sharply left, so it stops across the road about 17 m away with its right side towards him. Something in its lane, or getting stuck, makes it do that sooner.
- The crew gets out on the left, one every 0.35 s. Each has a post behind the car (`Enemy.post`), clear of the cabin, and shoots from there without side steps. He leaves it for good when the car blows up, the player gets around it, or is out of his range or out of sight for 4 s.
- The car takes damage, smokes, explodes and leaves a wreck like any other. If it blows up on the way, the crew dies in it and gives XP. Enemies the police run over give none. Once the crew is out the player can steal it.
- No more than 2 whole ones around the player. Cars and wrecks more than 70 m away and out of sight are taken away.
- Limits: it does not take corners, so on a connector or the dead end there is often no room for one and it is tried again every 3 s. No siren or flashing lights yet.
- To try one from the console: `__avenue.patrols.send(2, [1, 1, 1], { health: 1, damage: 1 })`.
- Test hooks: `window.__avenue.fleet` and `.driving`.

### Combat drones

`air/drone-pilot.ts` (flight, attacks, fall, hacked behaviour; pure), `air/drones.ts` (everything seen and heard) and `game/director.ts` (when). Numbers in `config/drones.ts`.

- From three stars on, groups of 2 or 3, at most 4 alive. They circle the player at 4 to 7 m high, come along the roads while a building is between them, and keep apart.
- The light turns red 0.8 s before a burst of 4 shots. They shoot only with a clear line, and share the turns to shoot with the enemies on foot.
- 60 health. Shot down, one falls and explodes where it lands, hurting whoever is there.
- To bring some from the console: `__avenue.drones.send(3, { health: 1, damage: 1 })`.

### Attack helicopter

`air/pilot.ts` (flight, attacks, health, fall; pure), `air/helicopter.ts` (everything seen and heard) and `game/director.ts` (when). Numbers in `config/helicopter.ts`; what it does to the player is in `docs/bestiary.md`.

- It keeps to the air over the roads, because most buildings are higher than its 22 m. It takes the same road graph as the enemies to reach the player and to follow him around corners (`pilot.test.ts` checks that it never enters a building).
- It attacks only with a clear line to him, looked for every 0.2 s against the building meshes. The hitboxes are in `hits.all`, the tail with the tag `head` (double damage).
- Its rockets use the `onlyPlayer` flag of an explosion: enemies and parked cars feel nothing, so they cannot give the player XP. The crash is a normal explosion and does.
- The bar at the top is `boss` in the HUD store (`BossBar`).
- To bring one from the console: `__avenue.helicopter.send({ health: 1, damage: 1 })`. While the game is paused, `__avenue.step(seconds)` plays time and `__avenue.camera.lookAt(x, y, z)` turns the view.
- Cost: about 0.55 ms per frame on an RTX 3060, on `low` and on `max`. Not measured on a phone.

### Hordes, stars and levels

Classes, star table, level gains and the reasoning are in `docs/bestiary.md`; the numbers in use are in `config/enemies.ts`, `threat.ts` and `progression.ts`.

- `game/director.ts` decides who comes and when: hordes of 30 s with a peak at the end, a star every four hordes, five stars at 8:00. Four hordes later the map is won (`WIN` in `config/threat.ts`): the badge is saved (`game/profile.ts`) and `hud/WinMenu.tsx` asks him to flee (the run is paid and over) or to fight on. It gets how many are alive of each tier and answers with tiers to spawn; `squad.ts` puts them on the street. `game/places.ts` has the places: 5, 10, 15, 20 and 25 enemies at one to five stars, 3 of the strongest tier, 5 of the one before, the rest shared. While they are all taken the spawn clock stands still. At five stars every horde adds 15% health and 10% damage to new enemies, without end.
- Kills give XP (`game/progression.ts`). A level, up to 50, raises the player's attributes (`player/stats.ts`) and gives back half of the maximum health. The weapon, the movement and the player read those attributes, never the base numbers.
- Kills ($1 per XP in downtown, $2 in the suburb, $4 in the desert: `pay` in `config/enemies.ts`) and hordes survived ($10) earn money, paid once when the player dies or flees after winning; a run left before that pays nothing (`game/earnings.ts`, numbers in `config/economy.ts`). The balance and what was bought stay in `localStorage` (`game/profile.ts`). For testing, `INFINITE_MONEY` in `config/economy.ts` makes the shop free (off by default): the HUD then shows the infinite balance in place of what the run has made, purchases are kept and the saved balance does not change. The shop (`hud/ShopMenu.tsx`) opens from the home menu and the death screen. It has three tabs (`SHOP_TABS`): **Hacks** with their versions; **Passive implants**, which only change numbers, three levels each: more RAM (up to 6), faster loading (up to x2), Pangolin Skin (up to 20% less damage) and Smart hands (reloads up to 30% faster), the last two multiplied with what the levels of the run give (`player/stats.ts`); **Active implants**, which change how he plays: the super jump, the dash and, once he has the super jump, the grapple hook. The versions of a hack show up once he owns it, the RAM levels once he owns any hack. A version that needs more RAM than he has can be bought but not picked. The plan is in [docs/cyberpunk-features.md](docs/cyberpunk-features.md).
- Each level also opens the upgrade menu (`hud/UpgradeMenu.tsx`): the game stops until the player takes one card, and several levels at once give several menus. The cards (`game/upgrades.ts`, numbers in `UPGRADES`) are a new weapon and +20% maximum health, which adds up. Both last until the run ends. Test hook: `window.__avenue.gainXp(6)`.
- The weapon on offer is drawn from a queue of those the player does not carry (`game/draw.ts`, which knows nothing about weapons). It starts in the order of `WEAPONS`, and each place has half the chance of the one before (`UPGRADES.drawRatio`), worked out again for every draw: 50.1% to 0.2% with nine weapons, 50.8% to 1.6% with six. A weapon taken leaves the queue; one dropped goes to its end, the pistol too. A new run starts the queue over. `window.__avenue.odds()` shows the current chances. A new weapon only needs its entry in `WEAPONS`.
- With the four slots full, the weapon card asks which one to drop; the new one takes its slot. "Back" returns to the same cards, without a new draw.
- `enemies/fire-turns.ts` limits how many shoot at once (2 at one star, 8 at five). A running player is hit half as often.
- An enemy who is stuck, or farther than 60 m and not getting closer for 5 s, is moved near the player, out of sight, with the health he had. If he was never hit and a stronger class has a free place, that one comes instead.
- With the player on the move, 60% of the spawns come from ahead of him; if there is no hidden spot there, from 110 m or more. Without this, walking along the avenue was a way to never get hurt.
- Releasing the mouse (Esc) pauses the game.

### Enemies: the officer

The five classes (`OFFICER`, `TROOPER`, `RIOT`, `TACTICAL`, `SOLDIER`) share the behaviour below. The numbers below that name `OFFICER` are the ones the others start from.

The officer has his own model. The other four are `public/3D/enemies/<class>.glb`, about 7,000 triangles, 20 bones, 3 materials and 3 clips each (`Walk`, `Fire Walk`, `Fire Idle`), with a gun of `viewmodel/` in their hands and a neon visor in the colour of the class. `art/soldiers/build_soldier.py` makes them; its sources are in `public/3D/soldiers/`, which is not in git. A material with `neon` in its name keeps its own colour and glow (`load-skinned.ts`).

- Bodies and gear: "3 soldier low poly (outdated)" by buh-late, CC-BY-4.0, <https://sketchfab.com/3d-models/3-soldier-low-poly-outdated-9b5bd75966764a87ae09c8b77e21f4c2>; credit required.
- Gas masks: `art/masks/` holds five, three for the police (`patrol`, `panorama`, `assault`) and two for the gangs (`patched`, `mohawk`), each full and `_low`. `fit_mask.py` puts one on an enemy in place of his head. The riot wears `patrol`, the tactical `assault`, the trooper and the soldier `panorama`, darkened (`SHADE` in the script): about 8,000 triangles and 4 materials each. The officer's `patrol` is written straight into a copy of his file by `fit_officer.py`: 13,300 triangles, 5 materials. The masks bring their own metalness and roughness maps, which `load-skinned.ts` keeps. Made from "Gas Mask "Hamster"" by DenisKorablyov, CC-BY-4.0, <https://sketchfab.com/3d-models/gas-mask-hamster-81f4750839c74cb0bb088de8ff79cd11>; credit required.
- Gangsters: `art/gangs/build_gangs.py` makes five from one civilian body, tiers 1 and 2 of the suburb (`GANGS_AND_POLICE` in `config/enemies.ts`; every map names who comes in `CityMap.foes`): `runner`, `scav`, `looter`, `spike` and `brute`, with their own skin, build, height, clothes, gun and mask (`GANG` in the script). Three wear looted police masks, scratched and painted over. About 8,000 to 10,300 triangles, 4 materials, the same 20 bones and 3 clips as the soldiers. Body: "Gangster 2255" by 00amza, CC-BY-4.0, <https://sketchfab.com/3d-models/gangster-2255-2f9e7704dee047a2916c2b9f81c951ff>; credit required.
- Motion: Mixamo "Firing Rifle" and "Rifle Start Run". They may ship inside the game, but not as loose files.

`game/app/city/enemies/` (type data in `config/enemies.ts`), created by `game/app/city/game/game.ts`. Model: `game/public/3D/enemies/officer.glb`, made from `game/public/3D/police_1.glb` ("SCP:CB | Legacy Mobile Task Force" by ThatJamGuy, CC-BY-4.0, source <https://sketchfab.com/3d-models/scpcb-legacy-mobile-task-force-0202975df86f4c88a654516e464c245f>; credit required). Skinned, 58 bones, 7 clips at 24 fps (`Idle`, `Walk`, `Fire Idle`, `Fire Walk` are used; `Calm *` and `Fire` are not). The GLB is ~2.8 m tall and is scaled at load to 1.8 m. It uses `KHR_materials_pbrSpecularGlossiness`, which this three.js does not read, so `enemies/load-skinned.ts` takes the diffuse texture from the JSON and sets it as the base map.

- Behaviour (`OFFICER` in `config/enemies.ts`): enemies spawn out of the player's sight and 45 to 300 m away by road. `spawnPoint` (`enemies/spawn.ts`, pure) accepts a point when the walking distance to it (`pathLength` in `nav.ts`: through the junctions, straight on the same road) is between 45 m and 300 m, the straight distance is at most 200 m, and the player cannot see it: either there is no clear line to it (building, fence or wall in between) or it lies outside his view cone (`OFFICER.spawn.hideAngle`, 60 degrees from where he looks; half the horizontal FOV is about 51 degrees at 16:9, plus a margin). It looks at candidates in this order and takes the first acceptable one (at most 23 checks): 8 on the player's own road, alternating ahead of him and behind him (45-55 m plus 12 m per lane away, four lanes, then 30 m farther for every pair, so the whole road is scanned); then, only if none was acceptable (typically near a road end looking down the long side), 3 points on each other road (level with the player, and 45+ m either side), nearest by road first, which buildings usually hide; then the farthest candidate by road that is within the limits. On a straight avenue that means behind the player, or ahead only when something blocks the view; near a road end it can be on a neighbouring street. Each officer is in one of three states (`enemy.state`, set every frame by `think` in `enemies/brain.ts`): `chase` (no line of sight to the player, or still beyond `stopDist`, 12 m: walk toward him), `engage` (line of sight and inside `stopDist`: stand, shoot and strafe) and `idle` (the player is dead). The animation clip follows the state.
  - Navigation (`enemies/nav.ts`): the map is a road graph, made by `createNav` from the `ROADS` in its plan. Its nodes are the junction centres (A1 and A2 at each connector), the four bends and the end of the north stub; its edges are the road pieces between neighbouring nodes. A clear line is a 2D segment test against the building footprints and fences, grown by the officer's radius. Without one, the officer follows the junctions that `findPath` returns (Dijkstra from his road to the player's road; none when both are on the same road), reaching each within `waypointRadius` (3 m). The route is recalculated every `repathInterval` (0.5 s, staggered per slot). When no junction is left and the player is still out of sight (same road, but an alley or a fence in between), he walks along his road to the point level with the player (`roadPoint`) and waits there instead of pushing against the building.
  - Flanking: while chasing with a clear line, each slot aims at a point `flank` metres to one side of the player, perpendicular to the approach (`OFFICER.flank.spread` = 5 m; slots alternate sides and get 2.5 to 5 m), so the squad does not walk in a single file. If that point is not in sight (a wall beside the player) he aims at the player. Following waypoints is not affected.
  - Strafing: in `engage` he alternates short side steps (`OFFICER.strafe`: 1 m/s, 0.6 to 1.6 s per step, 0.8 to 2.5 s standing between steps; the side is chosen with the officer's rng), always perpendicular to the direction to the player, with the walking-fire clip. A step that does not get anywhere (wall, comrade) ends at once. Shooting is unchanged: the timer fires whether he stands or strafes.
  - They push each other apart and slide along buildings with the same circle-vs-rectangle collision as the player. The stuck check does not apply while he is in range and in sight (waiting behind a comrade there is not being lost). With less than `stuckProgress` (0.5 m) covered over `stuckTime` (2 s) he recalculates the route at once; after a second such period (`stuck`) the squad moves him near the player (see above).
  - They walk at 3.3 m/s (`Walk`), may shoot inside 40 m (`Fire Walk`) and stand at 12 m (`Fire Idle`). One hitscan shot per ~0.8 s while they hold a turn, 6 damage, hit chance 0.8 at point blank falling to 0.15 at 40 m. A ray from the muzzle checks line of sight; a wall in the way blocks the shot. Misses draw a tracer past the player.
- Damage: a hit does the player's damage (20 at level 1), a head hit x2. There is no death clip: the body falls backward with loose limbs (`goLimp` in `enemies/view.ts`, bones in `limp`), bullets pass through the corpse, and it is cleared after 3 s (its model goes back to a pool).
- Hitboxes are invisible meshes (a box, and a sphere for the head) in `hits.all`, which the weapon ray tests, but not in `hits.solid`, which the enemies' own line-of-sight ray tests.
- Player: 150 HP at level 1, bar at the bottom centre with the XP bar under it, red flash when hit, hit marker on the crosshair when a bullet lands. Health comes back after 3 s without a hit. At 0 HP the pointer is released and a death screen shows the run (stars, time, horde, kills, level) and "Restart". Test hooks (dev builds only) are in `window.__avenue` (`game/debug.ts`): `squad`, `enemies`, `director`, `player()`, `gainXp(n)`, `step(seconds)`, `hits`, `renderer`.

---

## 8. Getting started

Requirements: Bun 1.3.14 (or npm, pnpm or yarn; `bun.lock` is the lockfile).

```bash
cd game
bun install
bun dev
```

Then open <http://localhost:3000> for the menu, <http://localhost:3000/city?mode=fps> for the avenue, or <http://localhost:3000/simulation> for the simulator directly.

Other scripts (from `game/package.json`): `bun run build`, `bun run start`, `bun run lint`, `bun run test`.

The demolition demo fetches its assets from `/buildings/commercial_01/` (`ASSET_BASE`), which maps to `game/public/buildings/commercial_01/`.

---

## 9. Known issues

- `.claude/skills/` is git-ignored (see the root `.gitignore`), so the skill library is local to this machine.
- The visual direction is undecided: cel-shaded (original brief) versus PS2 GTA look. See §1.
- Three.js version: the game uses `^0.187` from npm.
- Not measured: frame rate with a full street of enemies on a real phone. The limit is 25 at five stars, plus police crews, on every graphics quality (`config/threat.ts`).
- The enemy models have no run clip: soldiers slide a little.
- Unused files that were removed from the repo during cleanup are kept outside it in `/home/desktop/cyberpunk-psycho-removed/`. Delete that folder when you no longer need it.

---

## 10. Roadmap

The phased plan, in order. One phase at a time.

| Phase | Goal |
|---|---|
| 0 | Project foundation: scene, camera, lights, input |
| 1 | Player movement with collisions and camera follow |
| 2 | First urban map: streets, sidewalks, simple buildings, parked cars |
| 3 | Basic combat: aim, one weapon with fixed stats, damage and death |
| 4 | First enemy: chase, attack, XP reward (done) |
| 5 | Spawn system and waves over time (done) |
| 6 | XP and levels (done), upgrade selection (done: weapons and health) |
| 7 | Police threat: stars, police and tactical units (done) |
| 8 | Vehicles and destruction: cars to steal and drive, with health, explosions and area damage (done) |
| 9 | Special units and military: attack helicopter (done), war tank |
| 10 | Visual identity: cel shading, outlines, particles |
| 11 | HUD and game flow: start, defeat, restart, upgrade screen |
| 12 | Balance and performance |
| 13 | Cyberpunk powers for enemies and player: super speed, electric and thermal weapons (burn), hacks. Ideas in `docs/bestiary.md` §4 |

Destructible buildings (the Voronoi pipeline in §2) are in for all eleven models. Next: sound, threat and balance.

---

## 11. Documentation index

- `README.md`: this file, the project overview.
- `AGENTS.md`: rules for AI agents. Read it before changing code.
- `docs/bestiary.md`: enemy classes, threat stars, player levels, and long-term ideas (cyberpunk powers).
- `docs/improvements.md`: code improvements backlog (config extraction, shared utilities, player and enemy separation, ECS evaluation). Analysis only, not scheduled.
- `.claude/skills/*/SKILL.md`: Blender and art-direction skills for agents.
