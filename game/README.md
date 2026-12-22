# Cyberpunk Psycho Survivor

A browser action-survival game built with **TypeScript**, **Three.js** and **Rapier** physics. The player is a cyberpsycho who causes chaos in a futuristic city, survives escalating waves of police, and levels up between fights, Vampire Survivors style.

> **Status: prototype.** Two things exist today: a building-demolition demo (`/simulation`) and a first-person test avenue (`/city`) with one pistol, one enemy type (police officer) and a basic HUD. XP, levels, waves, threat stars and vehicles are planned, not built.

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

### Scope limits (current brief)

- Weapons have fixed attributes. No builds, crafting, inventories or weapon combinations.
- Only cars explode and damage nearby enemies for now.
- Buildings are static in gameplay. They are simple modular blocks until destructible Blender assets arrive.
- Bounded map. No infinite open world.

---

## 2. Destruction approach

Destructible buildings are made in **Blender** and split with **Voronoi cell fracture**:

1. An intact building is exported as `intact.glb`.
2. The `voronoi-fracture` skill (`.claude/skills/voronoi-fracture/`) splits it into irregular convex blocks. Each large block gets a solid concrete inner core so broken faces look solid. Output is `collapse.glb` (static, no animation) plus `metadata.json` with per-block dimensions and convex-hull collider hints.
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
│   ├── bestiary.md            Enemy classes and horde plan (planned, not built)
│   └── improvements.md        Code improvements backlog (analysis only, not scheduled)
├── game/                      Next.js + Three.js + Rapier app (the game)
│   ├── app/
│   │   ├── page.tsx           Home route `/`: menu with "Play" (opens `/city?mode=fps`) and "Simulator"
│   │   ├── layout.tsx         Root layout, Geist fonts, metadata
│   │   ├── globals.css        Global styles (Tailwind)
│   │   ├── simulation/
│   │   │   └── page.tsx       Route `/simulation`, renders the demolition simulator
│   │   ├── components/
│   │   │   └── BuildingCollapseDemo.tsx   Demolition simulator (see §5)
│   │   └── city/              Route `/city`: two parallel avenues joined by three connector streets, 108 building lots
│   │       ├── page.tsx
│   │       ├── CityAvenue.tsx The /city page: toolbar and HUD around the game
│   │       ├── plan.ts        Street dimensions, asset footprints, lot sequences, camera presets
│   │       ├── street.ts      Asphalt, kerbs, median, markings, crosswalks, lamps, signals
│   │       ├── neon.ts        Neon signs, LED lines, environment map, pooled lamp lights
│   │       ├── config/        Tuning numbers: player.ts, weapons.ts, enemies.ts, render.ts, world.ts
│   │       ├── core/          Shared helpers: math, audio (one AudioContext), collision, hits, target, textures, three-utils (disposeObject)
│   │       ├── fx/            tracers.ts (bullet tracers, weapon and enemies), impacts.ts (bullet holes and sparks)
│   │       ├── player/        player.ts (health, damage, death), input.ts (keys, mouse, pointer lock), movement.ts (walking + collision)
│   │       ├── game/          game.ts (scene, loop, wiring), hud-store.ts, debug.ts (`window.__avenue`, dev builds only)
│   │       ├── world/         renderer.ts (post-processing), grade.ts, outline.ts, lighting.ts, puddles.ts, lots.ts (places the building GLBs), walls.ts (debug overlay)
│   │       ├── hud/           Hud.tsx: crosshair, hit marker, hurt flash, ammo counter, health bar, death screen
│   │       ├── weapons/       weapon.ts (ammo, reload, aim, hitscan), viewmodel.ts (fps_hands.glb, procedural animation, flash), sounds.ts
│   │       └── enemies/       types.ts (enemy type as data), enemy.ts (state + rules), brain.ts (decisions), nav.ts (road graph, path and line of sight: pure), view.ts (model, animation, hitboxes), squad.ts (spawn, shooting, respawn, stuck and leash fallbacks), spawn.ts (where a spawn lands: pure), load-skinned.ts
│   └── public/
│       ├── 3D/                GLBs for the city, weapon and enemy (see §6)
│       ├── buildings/commercial_01/   Fractured demo building (intact, collapse, metadata)
│       └── draco/             Draco decoder used by `*_optimized` GLBs
└── .claude/
    ├── launch.json            Dev-server config for the Claude Code preview
    └── skills/                Blender and art-direction skill library for agents (git-ignored)
```

---

## 5. Prototype 1: building demolition

Route `/simulation`, opened from the **Simulator** button on the home menu.

`game/app/components/BuildingCollapseDemo.tsx` (about 1,000 lines, client component) is the simulator.

What it does:

- Builds a dark cyberpunk scene: fog, a grid floor, procedural neon towers as backdrop, magenta and cyan point lights, ACES tone mapping and PCF soft shadows.
- Loads `metadata.json`, `intact.glb` and `collapse.glb` in parallel with Rapier initialisation.
- Shows the intact building. Clicking **DEMOLISH BUILDING** runs the collapse:
  - Each block becomes a dynamic Rapier body with a convex hull from its mesh vertices. Hulls are shrunk to 0.995 so neighbouring cells do not start overlapping.
  - Each block gets a deterministic outward and downward impulse (`mulberry32` seeded per block), so every run looks the same.
  - Ground is a fixed 340 m cuboid. Fixed 60 Hz physics step, at most 3 sub-steps per frame.
  - A camera shake and 900 dust particles play at impact.
- The collapse ends when blocks settle, or after 12 s. Phase then becomes `ruins`. **REBUILD** resets the intact building.
- Phases: `loading → intact → collapsing → ruins`, plus `error`.
- OrbitControls for mouse orbit and zoom.
- Debug hook: `window.__collapseDemo` exposes `trigger()`, `reset()` and `getStats()` for automated checks.

It is a standalone demo: it has no player, enemies or weapons and does not use the `/city` code.

---

## 6. City assets

All city GLBs live in `game/public/3D/`. Units are meters, with Y up.

Every city GLB carries a big `Ground_Plane` slab (90–200 m) that is **not** part of the building. The table gives the **real** footprint with the slab stripped (front is +Z in every model). The footprints used by the game are in `ASSETS` in `game/app/city/plan.ts`.

| File | Real W × H × D (m) | Role in city |
|---|---|---|
| `cyberpunk_grocery_v2.glb` | 27 × 10 × 17 | Corner shop |
| `cyberpunk_building_v2.glb` | 16 × 24.7 × 14 | Mid-rise infill |
| `building_under_construction.glb` | 35.6 × 19.7 × 22 | Set dressing |
| `future_fastfood.glb` | 19.8 × 11.9 × 14.1 | Street POI |
| `cyberpunk_bank_v2.glb` | 60.4 × 56 × 44.7 | Civic landmark |
| `soviet_u_block_optimized.glb` | 85.3 × 39.7 × 29.8 | Perimeter block, courtyard opens to the front (Draco) |
| `cyberpunk_tower.glb` | 31.2 × 86.4 × 29.7 | Tower |
| `cyberpunk_money_tower_v2.glb` | 29.7 × 148 × 22.3 | Downtown skyscraper. The ground slab is merged into its `Props` mesh, so the city cuts it at load (`trimBelow`) |
| `cyberpunk_brutalist_tower.glb` | 17.4 × 48.6 × 13.1 | Slim tower |
| `future_police_station.glb` | 46.6 × 35.1 × 25.2 | Police station |
| `neon_grocery.glb` | 49.9 × 26 × 30.6 | Neon mall, placed at scale 1.0 |
| `fps_hands.glb` | — | First-person pistol and hands (see Weapon below) |
| `police_1.glb` | — | Police officer, skinned (see Police officer below) |

Notes:

- `commercial_01` (Voronoi demo, in `game/public/buildings/commercial_01/`) is built from `cyberpunk_brutalist_tower.glb`.
- `*_optimized` files need a `DRACOLoader`. Without one the scene loads empty and fails silently.
- Older variants (v1 of the bank, building, grocery and money tower, plus the heavy `soviet_u_block.glb`) were removed because the game uses the files above.

### Scale and layout rules

- 1 Three.js unit = 1 m.
- Standard street 14 m curb to curb. Alley 6 m. Avenue 24 m kerb to kerb, connector 16 m, avenues 160 m apart (see `app/city/plan.ts`).
- Player eye height 1.70 m. Door 2.10 m. Lane 3.2–3.6 m. Sidewalk 3–5 m.

---

## 7. Prototype 2: first-person avenue (`/city`)

Opened from the **Play** button on the home menu (`/city?mode=fps`). Two parallel avenues (A1 at z = 0, A2 at z = 160), three connector streets between them (x = -220, 0, 220), a dead-end stub north of A1 at x = 0, and 108 lots filled with the GLBs above. `game/app/city/world/walls.ts` draws the invisible collision walls as a debug overlay.

### Weapon (first gameplay mechanic)

`game/app/city/weapons/` (`weapon.ts` rules, `viewmodel.ts` hands and animation, `sounds.ts`), used by `game/app/city/game/game.ts` in FPS mode. Model: `game/public/3D/fps_hands.glb` (Sig Sauer P225 + hands, CC-BY-4.0 by Ulrik Langvandsbråten, authored in cm, no skeleton, no animations).

- Pistol, hitscan from the screen centre. Fixed stats in `PISTOL` (`config/weapons.ts`): 12 rounds, 0.17 s between shots while the trigger is held, 1.35 s reload, infinite reserve (no ammo pickups exist yet).
- Controls: hold left click to fire (pointer must be locked; Esc pauses), hold right click to aim down the sights (gun moves closer and centred, crosshair dot hides, bob and recoil shrink; cancelled by a reload), `R` reloads, empty click reloads automatically.
- The viewmodel has its own scene, drawn as a second `RenderPass` with the depth cleared, so it never clips into walls and is not fogged. Animations are procedural: recoil, reload dip, walk bob, mouse sway, draw-in.
- Effects: muzzle flash and light, moving tracer, bullet-hole decals (pool of 40), sparks, synthesised gunshot (WebAudio, no sound files).
- Bullets hit the buildings, street, ground and the officers' hitboxes (`PISTOL.damage` = 20 per hit). The lamp light-shaft cones and ground glows are not solid: their `raycast` is a no-op, so bullets pass through them. `weapon.lastHit()` returns the point, distance and object of the latest shot.
- HUD: ammo counter bottom right. Test hook: `window.__avenue.weapon`.

### Police officer (first enemy)

`game/app/city/enemies/` (type data in `config/enemies.ts`), created by `game/app/city/game/game.ts`. Model: `game/public/3D/police_1.glb` ("SCP:CB | Legacy Mobile Task Force" by ThatJamGuy, CC-BY-4.0, source <https://sketchfab.com/3d-models/scpcb-legacy-mobile-task-force-0202975df86f4c88a654516e464c245f>; credit required). Skinned, 58 bones, 7 clips at 24 fps (`Idle`, `Walk`, `Fire Idle`, `Fire Walk` are used; `Calm *` and `Fire` are not). The GLB is ~2.8 m tall and is scaled at load to 1.8 m. It uses `KHR_materials_pbrSpecularGlossiness`, which this three.js does not read, so `enemies/load-skinned.ts` takes the diffuse texture from the JSON and sets it as the base map.

- Behaviour (`POLICE` in `config/enemies.ts`): two officers spawn out of the player's sight and 55 to 300 m away by road. `spawnPoint` (`enemies/spawn.ts`, pure) accepts a point when the walking distance to it (`pathLength` in `nav.ts`: through the junctions, straight on the same road) is between 55 m and 300 m, the straight distance is at most 200 m (the leash), and the player cannot see it: either there is no clear line to it (building, fence or wall in between) or it lies outside his view cone (`POLICE.spawn.hideAngle`, 60 degrees from where he looks; half the horizontal FOV is about 51 degrees at 16:9, plus a margin). It looks at candidates in this order and takes the first acceptable one (at most 23 checks): 8 on the player's own road, alternating ahead of him and behind him (55-65 m plus 12 m per slot away, then 30 m farther for every pair, so the whole road is scanned); then, only if none was acceptable (typically near a road end looking down the long side), 3 points on each other road (level with the player, and 55+ m either side), nearest by road first, which buildings usually hide; then the farthest candidate by road that is within the limits. On a straight avenue that means behind the player, or ahead only when something blocks the view; near a road end it can be on a neighbouring street. Every spawn (start, respawn after death, stuck and leash respawns) goes through one `spawn(slot)` in `squad.ts`, so a wave system can reuse it. Each officer is in one of three states (`enemy.state`, set every frame by `think` in `enemies/brain.ts`): `chase` (no line of sight to the player, or still beyond `stopDist`, 10 m: walk toward him), `engage` (line of sight and inside `stopDist`: stand, shoot and strafe) and `idle` (the player is dead). The animation clip follows the state.
  - Navigation (`enemies/nav.ts`): the map is a road graph. Its nodes are the junction centres (A1 and A2 at each connector) plus the end of the north stub; its edges are the road pieces between neighbouring nodes. A clear line is a 2D segment test against the building footprints, fences and walls, grown by the officer's radius. Without one, the officer follows the junctions that `findPath` returns (Dijkstra from his road to the player's road; none when both are on the same road), reaching each within `waypointRadius` (3 m). The route is recalculated every `repathInterval` (0.5 s, staggered per slot). When no junction is left and the player is still out of sight (same road, but an alley or a fence in between), he walks along his road to the point level with the player (`roadPoint`) and waits there instead of pushing against the building.
  - Flanking: while chasing with a clear line, each slot aims at a point `flank` metres to one side of the player, perpendicular to the approach (`POLICE.flank.spread` = 5 m; slots alternate sides and get 2.5 to 5 m), so the squad does not walk in a single file. If that point is not in sight (a wall beside the player) he aims at the player. Following waypoints is not affected.
  - Strafing: in `engage` he alternates short side steps (`POLICE.strafe`: 1 m/s, 0.6 to 1.6 s per step, 0.8 to 2.5 s standing between steps; the side is chosen with the officer's rng), always perpendicular to the direction to the player, with the walking-fire clip. A step that does not get anywhere (wall, comrade) ends at once. Shooting is unchanged: the timer fires whether he stands or strafes.
  - They push each other apart and slide along buildings with the same circle-vs-rectangle collision as the player. The stuck check does not apply while he is in range and in sight (waiting behind a comrade there is not being lost). With less than `stuckProgress` (0.5 m) covered over `stuckTime` (2 s) he recalculates the route at once; after a second such period (`stuck`) the squad respawns him near the player. A living officer farther than 200 m (`leash`) from the player is respawned the same way. Both are last resorts that normal pathing should make rare.
  - They walk at 1.7 m/s (`Walk`), start shooting inside 40 m (`Fire Walk`) and stand at 10 m (`Fire Idle`). One hitscan shot per ~0.8 s, 8 damage, hit chance 0.8 at point blank falling to 0.15 at 40 m. A ray from the muzzle checks line of sight; a wall in the way blocks the shot. Misses draw a cyan tracer past the player.
- Damage: 60 HP; body hit = 20, head hit = x2. There is no death clip: the body falls backward, bullets pass through the corpse, and a new officer walks in 5 s later.
- Hitboxes are invisible meshes on layer 1 (a box and a sphere for the head); the weapon ray enables layer 1, the officers' own line-of-sight ray does not.
- Player: 100 HP, bar at the bottom centre, red flash when hit, hit marker on the crosshair when a bullet lands. At 0 HP the pointer is released and a death screen ("You died", "Restart") appears. Test hooks (dev builds only): `window.__avenue.squad` (`snapshot()`), `window.__avenue.player()`, `window.__avenue.hits`, `window.__avenue.renderer`.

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
- Most roadmap phases below (XP, waves, threat stars, vehicles, special units) are not started.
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
| 4 | First enemy: chase, attack, XP reward |
| 5 | Spawn system and waves over time |
| 6 | XP, levels, upgrade selection |
| 7 | Police threat: stars, police and tactical units |
| 8 | Vehicles and destruction: car damage, explosions, area damage |
| 9 | Special units and military |
| 10 | Visual identity: cel shading, outlines, particles |
| 11 | HUD and game flow: start, defeat, restart, upgrade screen |
| 12 | Balance and performance |

Destructible Blender buildings (the Voronoi pipeline in §2) are the path to building destruction. They are scheduled for after the static-building phase.

---

## 11. Documentation index

- `README.md`: this file, the project overview.
- `AGENTS.md`: rules for AI agents. Read it before changing code.
- `docs/bestiary.md`: enemy classes, threat stars, player levels and long-term enemy powers. Planned, not built.
- `docs/improvements.md`: code improvements backlog (config extraction, shared utilities, player and enemy separation, ECS evaluation). Analysis only, not scheduled.
- `.claude/skills/*/SKILL.md`: Blender and art-direction skills for agents.
