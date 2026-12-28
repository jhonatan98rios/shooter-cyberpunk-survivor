# Code improvements backlog

Analysis only. No code was changed to produce this document. Written on 2026-12-21, after the pistol, aim-down-sights and police officer work (the "walk and shoot" enemy), which was **not committed**. The repository has no commits yet.

## Progress

Steps 1 to 10 of section 10 were done on 2026-12-21, as moves with the same behaviour (the only intended behaviour change is the X3 leak fix). Nothing is committed.

| ID | Status |
|---|---|
| T2 | Done. `bun run lint` is clean. |
| R1 | Done: `fx/tracers.ts`. |
| R2 | Done: `core/audio.ts`, one shared `AudioContext`, closed once in `CityAvenue.tsx` cleanup. |
| R3 | Done: `core/three-utils.ts` `disposeObject`. It now also frees textures of the street, neon and city GLBs (before it did not). |
| R4 | Done: `core/math.ts` (`rand`, `mulberry32`, `angleDiff`, `turnToward`, `easeInOut`). The demo now imports `mulberry32` from here (same output). |
| R5 | Done: `core/textures.ts`. The enemy no longer imports from `weapon.ts`. |
| R7 | Done: `core/collision.ts`. |
| C1-C4 | Done: `config/player.ts`, `weapons.ts`, `enemies.ts`, `render.ts`, `world.ts`. Not moved: viewmodel scene lights and the sound recipes (kept inline on purpose), the lamp and signal dimensions in `street.ts`, and the marking sizes other than dash spacing, length and width. |
| R9, R10, R11, P3 | Done (step 4): `core/hits.ts` `HitWorld` owns the target lists (`solid`, `all`) and the creature hitbox tags. No `userData` bag, no layer numbers. The weapon applies damage itself through the tag (`hits.damage`) and reports a landed hit with `onDamage`; `police.hit()` is gone. `window.__avenue.hits` replaces reading `userData` in browser tests. |
| G1, G2, G3, G4, G6, R12 | Done (step 5). `CityAvenue.tsx` is now ~110 lines: toolbar + HUD. New: `game/game.ts` (`createGame`: scene, player state, weapon, enemies, input, frame loop, dispose), `game/hud-store.ts` (state the HUD reads through `useSyncExternalStore`), `game/debug.ts` (`window.__avenue`, installed only when `NODE_ENV !== "production"`), `world/renderer.ts`, `world/lighting.ts`, `world/lots.ts`, `world/walls.ts`, `hud/Hud.tsx` (Crosshair, HitMarker, HurtFlash, AmmoCounter, HealthBar, DeathScreen, StartOverlay). The ref bridge and the `(mode as Mode)` cast are gone. Per-frame red flash and hit marker still write the DOM style directly (no React re-render per frame). |
| P1, P2, P4, G7, E4 | Done (step 6). `fps.ts` is gone. `player/player.ts` is a `Player` class (hp, `takeDamage`, `reset`, `alive`, events `onDamage` / `onDeath`) that implements `core/target.ts` `Target`; `police.ts` now walks toward and shoots a `Target`, not the camera, and no longer takes `onPlayerHit` or a `playerAlive` argument. `player/input.ts` owns keyboard, mouse buttons, pointer lock and the click-to-lock rule; `player/movement.ts` owns walking and collision. Browser test hooks changed: `__avenue.fps.controls` is now `__avenue.input.controls`, `fps.teleport` / `fps.position` are `movement.teleport` / `movement.position`. |
| E1, E2, E6, E8, X3 | Done (step 7). `police.ts` is gone. `enemies/types.ts` (`EnemyType`, data only; `config/enemies.ts` `POLICE` is one), `enemy.ts` (`Enemy` class: hp, timers, `takeDamage`, `shotDone`, `clip`; no Three.js; plus `hitChance`), `brain.ts` (`think`: face, walk, separation, shot timers; no Three.js), `view.ts` (`EnemyView`: clone, mixer, hitboxes, flash), `squad.ts` (`createSquad`: spawn, line of sight and shooting, respawn, sound, tracers), `load-skinned.ts` (loader incl. the specular-glossiness workaround, reusable). `Enemy` takes an injectable `rng` (default `Math.random`), and `rand`/`randIn` in `core/math.ts` accept one, so rolls can be made repeatable in tests. Test hook `__avenue.police` is now `__avenue.squad`; `__avenue.renderer` was added (`renderer.info`). |
| X3 | **Confirmed and fixed.** Each respawn leaked its skeleton bone textures. Measured with `renderer.info.memory.textures` over 4 kill-and-respawn cycles of 2 officers: without `skeleton.dispose()` it went 67 → 74 → 80 → 86; with it, it stays at 68. `EnemyView.dispose` now calls it. |
| W1 | Done (step 8). `weapon.ts` is gone. `weapons/weapon.ts` has the rules (ammo, reload, cooldown, aim, the shot, damage through the hit tag), `weapons/viewmodel.ts` the hands model, its own scene, the procedural pose animation and the muzzle flash, `weapons/sounds.ts` the synthesised sounds, `fx/impacts.ts` bullet holes and sparks (takes its numbers as a parameter, so a second weapon can reuse it). Same public `Weapon` API. |
| G5 | Done, small gain. `world/lots.ts` now loads the GLBs with `Promise.all`, and `game.ts` loads the city, the pistol and the enemies together. Load time (page open to HUD ready, dev server, local disk, 3 runs each): before 2915 / 2815 ms, after 2951 / 2568 ms (one more run was 2951). That is within noise, so the gain is at most ~10%. Cost is the Draco decoding and the shader compiles, not the sequence. Not worth more work now. |
| E10 | Measured, no change needed. 30 officers (instead of 2, temporary change, restored): frame time stayed at the 16.7 ms vsync cap, `squad.update` averaged 0.92-0.96 ms, one spike of 12 ms (not traced). The player died within seconds, so the shooting path ran too. |
| X1 | Measured, not needed. Line-of-sight raycasts against `solid` (63 meshes) are inside that 0.9 ms for 30 officers. The enemies' movement decisions use a 2D rect line of sight (`nav.ts` `hasLineOfSight`, added with navigation, phase A); that is a separate segment-vs-rectangle test and does not replace the mesh raycast that decides whether a shot is blocked (`squad.ts` `tryShoot`), which is unchanged. Whether the shot raycast should also move to the 2D test is open until a bigger count or a slower device shows a problem. Not measured: a weak GPU/CPU, a real 60-fps game-loop profile, and the 12 ms spike. |
| T1 | Done (step 10). `bun test` (Bun's built-in runner; `bun run test`). 162 tests in 9 files, ~15 s (about 14 s of that is the headless navigation simulation in `enemies/nav.test.ts`; the other tests take well under a second): `core/math`, `core/collision`, `core/hits`, `enemies/enemy` (damage, head multiplier, timers, clips per state, flank offset, fall, respawn, `hitChance`), `enemies/brain` (`think`: walking, states, flanking, strafing, stuck detector, same-road fallback, shot timing, wall and neighbour handling), `enemies/nav` (road graph, line of sight, `findPath`, `pathLength`, `roadPoint`, the simulation), `enemies/spawn` (out-of-sight rule, path length, fallback), `player/player`, `plan` (no two lots overlap, unique ids, fences not buried in buildings). Random rolls use `mulberry32`. Checked that a test fails when the head multiplier is removed. Added dev dependency `@types/bun` (types only, so `tsc` accepts `bun:test`). Not covered: weapon (needs Three scene and a GLB), `squad`, `view`, `game`, `lots`, all of it browser-tested instead. |
| R8, E7 | Partly. `startPose()` exists in `game.ts`. Enemy shot end vector is reused (`tmpEnd`). Left as is: `think` allocates one small `{x, z}` per walking enemy per frame, tracers clone two vectors per shot. Both are tiny next to the measured 0.9 ms for 30 officers (E10). |
| E5 (navigation), enemy AI phase A | Done. `enemies/nav.ts`: road graph (junction centres + the north stub end), `hasLineOfSight` (2D segment against the rects, grown by the body radius), `findPath` (Dijkstra, junction waypoints). `brain.ts` walks straight when it sees the target and follows the waypoints otherwise; stuck detector and `e.stuck` respawn fallback; the 120 m leash is now a 200 m last resort. Tests: `nav.test.ts` (graph, line of sight, paths, and a headless simulation of every start point on both avenues, the connectors and the stub reaching targets on other streets with the real `think`). E3 (states) followed in phase B (next row). |
| E3 (state machine), enemy AI phase B | Done. `Enemy.state` (`chase`, `engage`, `idle`) set by `think` in `brain.ts`; `Enemy.clip()` is derived from it (the old `moving` flag is gone, `clip` takes no argument). Flank offset: `type.flank.spread`, a fixed signed offset per slot (`Enemy.flank`, alternating sides), applied to the goal while chasing with a clear line and dropped when the offset point is not in sight. Strafing in `engage`: `type.strafe` (`speed`, `time`, `pause`), side chosen with the enemy's rng, ends at once when blocked, uses the `Fire Walk` clip. Same-road-but-out-of-sight fallback: `nav.ts` `roadPoint` (walk along the road to the point level with the target). `stuckProgress` moved to `type.stuckProgress`. Tests added in `brain.test.ts`, `enemy.test.ts` and `nav.test.ts`; the navigation simulation passes unchanged. Spawning out of the player's sight followed in phase C (next row). |
| Enemy AI phase C (spawn out of sight) | Done. `enemies/spawn.ts`: `isSpawnAcceptable` = walking distance (`nav.ts` `pathLength`: through the junctions, straight on the same road) between `spawn.dist` (55 m) and `spawn.maxPath` (300 m), straight distance at most `spawn.maxDist` (200 m, the leash, so the squad does not respawn him at once), AND not visible to the player: no 2D line of sight (`hasLineOfSight` against the world rects) or outside the view cone (`spawn.hideAngle`, 60 deg: half the horizontal FOV is ~51 deg for 70 deg vertical at 16:9, plus a margin). `spawnPoint` (pure) takes the first acceptable of: `spawn.tries` (8) candidates on the player's own road, alternating ahead and behind, every pair `scanStep` (30 m) farther (past the road end a candidate stops at `endMargin`); then `roadSamples` (3) points on each other road (level with the player, and a spawn distance either side), nearest by road first; else the farthest by road within the limits. At most 8 + 5 x 3 = 23 checks. A first version only retried the two spots ahead/behind, which left about 30-38% of spawns in plain view near avenue ends, on the connectors and on the stub (every spot on the player's road is visible there); the sweep after widening to other roads: 0-2% (avenue ends 2.0%, connectors 0%, stub 0%, avenue middle 0%). `squad.ts` passes `rects` and `target.facing`; every entry (reset, respawn after death, stuck and leash respawns) goes through the one `spawn(slot)`. No wave logic. On a straight avenue "ahead" is always in view, so enemies appear behind the player or, with a building between, ahead. `plan.ts` now exports `ROADS`. Tests in `spawn.test.ts` (hidden preferred, cone, path length, farthest fallback, other-road cases at road ends and the stub, a sweep under 5%, determinism, real map rects) and `nav.test.ts` (`pathLength`). |
| Performance pass from a DevTools trace (2026-12-21) | Done in four commits. (1) `world/renderer.ts` `warmup`: the scene, the viewmodel scene and throwaway copies of an enemy, a tracer and a bullet hole are compiled with `compileAsync` while the composer's target is bound (the screen would give different programs), then one warm-up frame builds the shadow, outline and post programs; the loop draws nothing until then. Dev server: 69 -> 47 programs, warm-up 4.4 s -> 2.2 s, no program created by shooting or spawning. Check with `__avenue.renderer.info.programs.length` before and after playing. (2) The sun shadow map is drawn once (every 50 ms in first person, for the enemies: `RENDER.sun.shadowInterval`, `renderer.setShadowsLive`); first person uses `camera.farFps` 500. Draw calls per frame: orbit 5451 -> 3539, road end 5548 -> 4806. (3) `config/quality.ts`: `high` and `low` tiers (a coarse pointer picks `low`, `?quality=low|high` forces one); `low` = pixel ratio 1, no MSAA, 2048 shadow map, no outline, no puddles, 4 + 3 pooled lights. The canvas itself no longer asks for antialiasing (the last pass is a quad). (4) `world/lots.ts`: each part of each building model is one `InstancedMesh` for all its lots (218 draw calls per pass instead of ~2,070 when everything is in view); `Lots.cull(camera)` runs every frame and keeps the lots in view, nearest first, at the front of each buffer, and `onBeforeRender` draws only those, while the shadow map and bullets still see every instance (`onAfterRender` restores `count`). `core/three-utils.ts` `hitNormal` applies the instance matrix to hit normals. Dev server, high tier, map centre: draws per frame 3376 -> 763 for the scene pass and 789 -> 258 for the outline pass. (An earlier note here gave a GPU time of 25.0 -> 18.5 ms; it came from runs at different spots and is not reliable. GPU timer queries on this machine swing by 10 ms or more with the GPU clock: hiding the mirror once made the frame slower. Compare draw calls and triangles, or alternate A and B in one page several times.) Transparent parts (bank glow, grocery glass and glow) now sort by the mesh origin, not per building. (5) The puddle mirror is the largest single GPU item (with it hidden a frame was about 7 ms of 12.7 ms shorter in one run): its texture is now 640x360 (was 1280x720, a quarter of the pixels) and it draws only the lots within `RENDER.puddles.mirrorRange` (250 m; they are a prefix of the near-to-far buffer, `Part.mirror`). At the map centre looking down the avenue: 1094 -> 1055 calls and 1934k -> 1810k triangles per frame; the pixel saving is by construction. The textures of every building are uploaded in the warm-up frame (70 textures before and after walking the whole map), so no texture warm-up is needed. Still open, in order of size: the enemy model has 12.5k triangles and is drawn in four passes with `frustumCulled = false`; the puddle mirror renders far more than its 200 m fade needs. Not measured: a real phone. |
| Phone performance pass (2026-12-22) | Trigger: 4 fps on a Galaxy A50 with the old `low` tier. Measured in that tier at the start point: the sun shadow map was 793k of 1,241k triangles per frame (below 20 fps its 50 ms refresh means every frame). Done: (1) `config/quality.ts` has three tiers, `low`, `medium`, `high`, and render resolutions (360p, 540p, 720p, native); `game/settings.ts` stores the choice (touch default: low, 360p), `hud/SettingsMenu.tsx` is the menu (main menu and pause), a quality change rebuilds the game, `?quality=` still forces a tier. (2) `low`: no shadows, no pooled or accent lights, Lambert materials (`core/simple-materials.ts`), no environment map, no post-processing chain, 150 m view distance with matching fog. `medium`: static shadow map, fake puddles, half-size bloom, 250 m. (3) `world/model-optimize.ts` merges building parts by material (all tiers: 218 -> 122 parts) and by colour (`low`: 32 parts), and makes a far version without small solids (`lodDistance`). A mesh simplifier (meshoptimizer) was tried and dropped: the models are loose boxes, it removed almost nothing. (4) The puddle mirror is drawn before the main render instead of inside it: nested, it made three.js rebuild the shader parameters of every lit material twice per frame. (5) `hud/PerfMonitor.tsx`, on from the menu or with `?stats`. Start point, `low`: 491 -> 58 draw calls, 1,241k -> 124k triangles. `high`, dev server, same spot: 12.8 -> 6.6 ms of CPU per frame. Side effect: `money_tower` lots now stand on the building line as planned; vertices left over from `trimBelow` used to inflate their box to 46 x 46 m, which set them back 13 m with invisible collision around them. The tiers were renamed the same day, see the next row. |
| Four quality tiers, from Galaxy A50 measurements (2026-12-22) | Measured on the phone: `low` holds 60 fps even at native (1782x822, 6.7 ms CPU). The old `medium` took 90 ms per frame at native, 84 at 720p, 69 at 540p and 35 at 360p, with 16-32 ms of CPU: too dear per pixel, and its 175 draw calls alone miss 60 fps. So the old `high` is now `max`, the old `medium` is `high`, and a new `medium` is built up from `low`: the same Lambert materials and merged parts, plus 2 pooled neon lights and 2 accents, lamp shafts, fake puddles, 200 m view, and the colour grade inside the materials (`installInlineGrade` in `world/grade.ts`) instead of a pass; no bloom, no shadows. It draws 52-63 calls and 139-182k triangles at the four test spots. Fake puddles (`medium`, `high`) read their noise from a 512 px repeating texture instead of computing it per pixel, so their layout changed. Touch devices start at 720p instead of 360p. A setting saved before the rename keeps its name, so it now means one step lower. `?off=post,lights,puddles,pbr,shadows` (any of them) switches parts of a tier off, to find what a device is slow at. **Not measured: the new `medium` and `high` on the phone, and which effect makes `high` slow there.** |
| Fake puddles removed (2026-12-23) | The neon-sheen puddles of `medium` and `high` looked wrong and cost a transparent layer over the whole street plus a 512 px noise texture. Only `max` has puddles now, with the real mirror; `Quality.puddles` is a boolean. Not measured: the gain on a phone. |
| Closed ring of avenues (2026-12-23) | A1 and A2 used to end at invisible walls (x = ±425). Now two side avenues (`SIDE_X`, x = ±440) join them through 90 degree bends. `plan.ts`: `BENDS`, `bendPoint`, `ringDistance` (also in the puddle shader) and `onKerb`; `WALLS`, `world/walls.ts` and the "Walls" button are gone. 108 -> 132 lots. The sun's shadow box is fitted to the city as the light sees it: it is smaller than before, and the west end, which was behind the light, now has shadows. Triangles, street view: `max` 1,193k -> 1,426k, `low` 310k -> 366k; draw calls unchanged. FPS not measured (the test pane runs at 1 fps). The stub at x = 0 stays a dead end, and police cars still take no corners, both on purpose. |
| Slow load on `low`, `medium` and `high` (2026-12-26) | The far version of a building part was kept in `mesh.userData.far`. `placeLot` clones a model once per lot (132 times), and `Object3D.clone` copies `userData` with `JSON.parse(JSON.stringify())`, so whole geometries went through text on every clone. They are now in a `WeakMap`, read with `farOf` (`world/model-optimize.ts`). Never put geometries in `userData`. Production build on a PC, cached assets, page open to end of warm-up: `low` 3.5-3.9 s -> 1.9-2.1 s, `medium` 3.6-3.7 s -> 2.0-2.1 s; with the CPU slowed 4x, `low` 12 s -> 5.9 s, `medium` 13 s -> 5.7 s. Street view screenshots are identical. `max` has no far version and does not change: its load is mostly shader compiling (about 4 s). Not measured: a real phone, `high`. |
| Lighter textures (2026-12-26) | `art/textures_to_webp.py` turned the PNG and JPEG textures inside seven GLBs into WebP, same resolution (quality 90; geometry, skeletons and animations checked byte for byte). First visit: 10.0 -> 8.3 MB. Images that would shrink by less than 30% were left alone (the four soldiers, the Money Tower facade). Run the script again after exporting a model with textures. Street, Crossing and Avenue 2 screenshots in `low` and `max` show no visible change; the two police cars were compared as textures only, not in the game. |
| Download from the menu (2026-12-26) | `hud/Preload.tsx` downloads the game's files (`game/preload.ts`, a list built from the configs) and Rapier while the player is in the menu; not with data saver on. Play to ready on a first visit, `low`, CPU slowed 4x, 6 Mbit/s: 17.3 s before, 14.6 s when Play is pressed at once (lighter textures only), 7.0 s after 10 s in the menu. At 16 Mbit/s: 8.6, 8.3 and 6.9 s. No file is downloaded twice, also when Play is pressed half way. One run each; not measured on a real phone. |
| Rest (decided not to do now) | R6 (one footprint type for Box/Glow/Fence/Wall/Rect): touches the map, fences, walls and collision for no behaviour change. C5 (split `plan.ts`): file is still readable and the new layout test guards it. E9 (waves): no gameplay need yet. W2 (weapon definitions): one weapon. X2, X4: no symptom. T3: `BuildingCollapseDemo` untouched beyond lint. Each can be picked up when its trigger shows up. |
| Lamp halos and coloured mist (2026-12-26) | `world/haze.ts`: a halo around every lamp head, and low mist in the colour of the lamps, shopfronts and median LEDs. Additive camera-facing cards in one draw call, no post pass and no ink on them. Strengths in `RENDER.haze`, reach per tier in `Quality.haze` (`low`: none); `?off=haze` switches it off. Neon signs get no halo: the lights of `neon.ts` hang in front of the facade with nothing visible there, so it looked like a floating ball. Dev server, RTX 3060, 1024x768, `max`, scene pass alone: 5.2 ms with it, 5.1 without, which is within the noise. **Not measured: `medium` on a phone.** |
| Rain (2026-12-26) | `max` only (`Quality.rain`), the tier with puddles; `?off=rain` switches it off. `world/rain.ts`: 5,000 streaks in a box that travels with the camera, moved in the vertex shader, and 220 splashes on the street, two draw calls, coloured by the pooled lamps and neon lights. `world/puddles.ts` draws the rings in the water (`RAIN` define). Numbers in `RENDER.rain`. It is left out of the puddle mirror, and gets no ink. Dev server, RTX 3060, 1024x768, whole frame at a puddle: 17.5 ms with it, 17.3 without. Known limit: it also rains under awnings. |
| Lightning in the clouds, sounds of the storm (2026-12-26) | `max` only, with the rain (`Quality.rain`). `world/storm.ts` decides when (every 25 to 60 s of play) and where, near where the player looks; `world/lightning.ts` is one far card with a baked cloud texture, drawn only while it glows, one swell without flicker. `world/weather-sounds.ts`: muffled thunder 1 to 4 s later, and a steady rain hush (`loopNoise` in `core/audio.ts`) that goes silent by itself in a pause or a hidden tab. Numbers in `RENDER.storm`. Test hook: `__avenue.strike()`. Dev server, RTX 3060, 1024x768: 8.0 ms per frame with a flash on screen, 8.1 without (noise). |
| Rain and lightning on `high` and `medium` (2026-12-26) | On trial: replaces the "`max` only" of the two rows above. `Quality.rain` is now the number of streaks: 5,000 on `max`, 4,000 on `high`, 2,000 on `medium`, none on `low` (no lightning or storm sounds there either). Splashes follow the streaks. The lightning card stands at 0.88 of the view distance of the tier and is sized to match, so it looks the same on all of them. `medium` draws straight to the screen, so both shaders tone map and grade their own colour. RTX 3060, 1024x768, scene render with and without rain: `medium` 1.36 / 1.32 ms, `high` 4.08 / 4.15 ms (noise). Not measured on a phone: compare `?quality=medium` with `?quality=medium&off=rain`. |
| Concrete slabs on the sidewalks (2026-12-26) | On trial, all tiers. `world/pavement.ts` draws one 1024 px texture on a canvas (2 m slabs, thin joints, four flat tones, a crack and two stains; no grain and no relief, to stay with the flat-colour style) and lays it by place in the world over the sidewalks and medians, so it runs on through the bends. The colour of the material makes up for the darker tones. No extra draw call. Numbers in `PAVEMENT` (`config/world.ts`). RTX 3060, 1024x768, looking down at the sidewalk, scene render with and without: `low` 1.47 / 1.47 ms, `max` 3.81 / 3.83 ms. Not measured on a phone. |
| 3D city behind the main menu (2026-12-27) | `game/menu-scene.ts` puts together the street, buildings, neon and weather of the game with nobody in it: no physics, enemies, cars or weapon. `hud/MenuBackdrop.tsx` shows `public/menu/backdrop.webp` (21:9, 184 KB, the first frame of the scene) at once and fades the 3D in over it; only then does `Preload` download the rest of the game. The picture stays on `low`, with data saver on and when the 3D fails. Numbers in `config/menu.ts`: take the picture again after changing the camera or the look of that street. 30 fps, stopped in a hidden tab; with reduced motion the camera stands still and there is no lightning. Sound starts after the first click or key, as browsers demand. Production build, headless Chrome, RTX 3060, 1600x900, cold cache on local disk: 3D ready after 4.2 s on `max`, 3.2 s on `high`, 2.0 s on `medium`, with two stalls of the page (0.8 and 0.7 s on `max`: creating the WebGL context, and linking the shaders). Play to ready after 7 s in the menu, two runs each: 7.4 and 7.7 s with the 3D menu, 9.0 and 7.4 s with the picture only. Not measured on a real phone. |
| Entrance of the money tower (2026-12-27) | The photo of a lobby on its ground floor is gone. `art/buildings/money_tower_door.py` (Blender, no window) writes a door of plain boxes into the GLB: dark glass, a frame that stands out half a metre, a thin cyan light. It uses two materials the building already has, so no extra draw call; 180 triangles. The black of the props palette is a mirror and caught white spots from the lamps, so the glass takes the matte black of the signs. The two posts of the canopy are back: `dropLooseRods` (`world/lots.ts`) took them for loose LED rods, and now spares what stands on the ground. The ruin has no door (`fracture_city.py` leaves it out). |
| Entrance of the brutalist tower (2026-12-27) | `art/buildings/brutalist_door.py` (Blender, no window) took away the plain block of glass on the ground floor, cut a recess 0.6 m deep into the concrete and put a double door in it: dark metal, the blue glass of the windows, a thin magenta light. Nothing stands out from the wall, or `placeLot` would move the building back from the sidewalk. Only materials the building has, so no extra draw call. The ruin (`commercial_01`) is unchanged. |
| Fences joined to the buildings (2026-12-27) | They were drawn on the building line, exactly as wide as the gap between two footprints, so most stood as lone pillars in front of the walls. Now a fence between two buildings is a block 7 m deep that starts where both have a wall and reaches 0.3 m into them (`drawn` in `plan.ts`, from the `wall` measures of each model in `ASSETS`); two corners of the ring get an L. The fences no longer run over the side of corner lots. Fences that end at a street corner are as before. What stops people and cars is still a thin box on the line, so the gaps cannot be entered. No extra draw call. |
| Downtown in a folder of its own (2026-12-28) | No change in the game. `maps/types.ts` `CityMap` is all the game knows of a map: lots, fences, roads (`createNav` in `enemies/nav.ts` makes the graph), kerbs, parked cars, lights, puddles, start, camera views and the builders of its street and neon. `game.ts` gets it in its options and hands it on; nothing outside `maps/downtown/` imports the plan any more, except the page, the menu scene and the preload, which name the map. Moved: `plan.ts`, `street.ts`, `cars/parking.ts` and the map's part of `neon.ts` and `world/puddles.ts`; the building models are in `config/assets.ts`. `plan.golden.test.ts` holds a fingerprint of the layout. Checked against the build before: same numbers for routes, spawns, geometry and shaders, same pixels in the 7 views on the 4 tiers (but for the 0 to 70 that also differ between two runs of one build), same 52 s of a simulated fight. File names in the older rows of this table are from before the move. |

**Working agreement (2026-12-21):** the user asked to implement all refactors in order (steps 5 to 10 of section 10), testing after each one, keeping this table up to date so the context can be compacted. Nothing is committed. After each step: `bunx tsc --noEmit`, `bun run lint`, `bun run build`, then a browser test (spawn, shoot, kill, die, restart, no console errors except the pointer-lock ones the Browser pane causes).

**Browser test recipe** (the pane cannot lock the pointer): open `/city?mode=fps`, set `__avenue.input.controls.isLocked = true`, hide the `.bg-black/40` overlay, aim by setting `input.controls.object.rotation` (order YXZ) toward `__avenue.police.snapshot()[i]`, fire with `canvas.dispatchEvent(new MouseEvent("mousedown", {button: 0, bubbles: true}))`, read `__avenue.weapon.lastHit()`, `__avenue.hits.tagOf(obj)`, `__avenue.player()`. Show the preview pane (`show_pane`) or the game loop is throttled.

Line numbers in the sections below are from **before** these moves, so they no longer match the files. Search by symbol.

These items will not all be done in one session, so each one is written to stand alone: where the problem is, why it matters, what to do, how big it is, and what could go wrong.

## How to read this

- **Scope read in full:** everything under `game/app/city/` (`CityAvenue.tsx`, `police.ts`, `weapon.ts`, `fps.ts`, `street.ts`, `neon.ts`, `plan.ts`, `page.tsx`, about 2,300 lines).
- **Only skimmed:** `game/app/components/BuildingCollapseDemo.tsx` (1,016 lines) and `game/app/simulation/page.tsx`. Statements about them are marked as such.
- **Line numbers** are for the code as it is today. They will drift. Search for the symbol if a number is off.
- **Effort** is a rough guess: **S** under an hour, **M** half a day, **L** a day or more. None of it was measured.
- **Priority:** **P1** do first (it unblocks other items or fixes a real defect), **P2** worth doing before the next gameplay phase, **P3** nice to have.
- **IDs** (`C1`, `R2`, ...) are stable names to refer to in later sessions.

## Summary

| ID | Item | Priority | Effort |
|---|---|---|---|
| T2 | `bun run lint` fails on 2 errors in `BuildingCollapseDemo.tsx` | P1 | S |
| R1 | Tracer system copied in `weapon.ts` and `police.ts` | P1 | S |
| R2 | Two copies of the synthesised audio code, two `AudioContext`s | P1 | S |
| R3 | Dispose code copied, and `disposeGroup` skips textures | P1 | S |
| R4 | `rand`, `mulberry32`, angle helpers defined in several files | P1 | S |
| R7 | Collision helpers live in `fps.ts`, enemies import them from there | P1 | S |
| C1-C4 | Tuning numbers buried inside implementation files | P1 | M |
| G1-G3 | `CityAvenue.tsx` does everything in one 336-line effect | P1 | L |
| P1 | Player (health, damage, death) lives in a React component closure | P2 | M |
| E1-E4 | `police.ts` mixes data, AI, view, shooting, audio, spawning | P2 | L |
| W1 | `weapon.ts` mixes ammo logic, animation, hitscan, effects, audio | P2 | M |
| P3 | Weapon-to-damage wiring is done by hand in the React component | P2 | S |
| R10-R11 | Untyped `userData` bag and magic layer number connect weapon and enemy | P2 | S |
| X1 | Every shot raycasts against full building meshes | P2 | M |
| X3 | Probable GPU leak: skeleton textures of dead enemies are never disposed | P2 | S |
| T1 | No automated tests | P2 | M |
| G5 | Assets load one after another | P3 | S |
| G6 | `window.__avenue` test hook ships in production | P3 | S |
| C5 | `plan.ts` mixes layout data with layout generators | P3 | S |
| ECS | bitECS evaluation | Decision | none now |

## 0. Why this matters for the roadmap

The README roadmap (`README.md` §10) says what is coming:

- **Phase 5, waves:** many enemies at once, spawned over time.
- **Phase 6, XP and upgrades:** the player's and weapon's numbers change at run time. Numbers that sit in `const` blocks inside implementation files are hard to modify safely.
- **Phase 7 and 9, police and tactical units, special units, military:** several enemy *types*. Today there is exactly one, and its name is in the file name.
- **Phase 8, vehicles and destruction:** cars also have health, take damage and die. That is a second thing that needs "health + damage" besides the player and the officers.

The code today is fine for one weapon and one enemy. It will get expensive at the second of each. The items below are ordered so the cheap, mechanical ones come first and the structural ones come before phases 5-8, not after.

---

## 1. Configuration out of implementation files

**Problem.** Tuning numbers are spread across files, and some are only literals in the middle of logic. To change how the game feels you have to read the logic.

### C1. Enemy numbers (`police.ts`)

- `POLICE` (13-26) is a good start, but it lives in the implementation file.
- Not in it, still literals in the code:
  - muzzle offset `GUN` (29), tracer speed and length (30-31), cross-fade `FADE` (32)
  - hitbox sizes (84-85, 171, 174)
  - hit chance formula `0.8 - dist * 0.017`, clamped to 0.15-0.8 (238)
  - enemy-to-enemy separation distance 0.9 (293), turn rate 6 rad/s (282)
  - shooting pose duration 1.2 s (308), retry delay when blocked 0.4 s (310)
  - shot interval jitter 0.8-1.25 (307), first shot delay 0.6-1.6 s (165)
  - death fall time 0.6 s (269), "answers when hit" 0.5 s (387)
  - spawn spread: `slot * 12`, `rand(0, 10)`, z within ±8, clamp 10 m from the end (189-190)
  - material metalness and roughness (353-354), flash and tracer colours (88, 90)

### C2. Weapon numbers (`weapon.ts`)

- `PISTOL` (11-20) holds only part of the numbers. `PISTOL.restPos` and `adsPos` are `THREE.Vector3` instances, so the config cannot be plain data.
- Literals in logic: draw-in time 0.45 (309), dry-fire cooldown 0.25 (258), aim blend rate 16 (326), recoil decay 17 (308), bob, sway and recoil factors (334-348), flash time 0.05 (265), light intensities 220 and 2.5 (361-362), spark count and speeds (132-141), muzzle position derived from the model box (422).
- `MODEL_SCALE`, `TRACER_*`, `DECALS`, `SPARKS` (22-27) are module constants.

### C3. Player numbers (`CityAvenue.tsx`, `fps.ts`)

- `PLAYER_HP` (`CityAvenue.tsx:20`).
- Start pose `(-30, 15, -Math.PI / 2)` written twice (204 and 220).
- Field of view 70 and 50 (217, 229).
- Walk 4.5, run 8, eye height 1.7, radius 0.4 (`fps.ts:7-10`).
- Key codes inline in `fps.ts` (74-114) and `KeyR` in `CityAvenue.tsx:260`. Mouse buttons are inline at 244-253.
- HUD thresholds: low-health limit 30 written 3 times (517, 520), hurt fade rate 2.5 and hit-marker fade rate 5 (416-417).
- Enemy aim point is "camera height minus 0.35", hard-coded in `police.ts:229`. It belongs to the player, not to the enemy.

### C4. Render and world numbers

- Sky colour, fog density, shadow map size and extent, all light colours and intensities, bloom settings, exposure: `CityAvenue.tsx` 137-148 and 267-333.
- Light pool sizes and intensities: `neon.ts` 129-146.
- Street palette `C`, lamp spacing (32 m), junction clearances, marking sizes: `street.ts` 23-34 and 124-202.
- `BuildingCollapseDemo.tsx` has its own copy of the renderer setup (370-379, exposure 1.22) with different values. Skimmed, not studied.

### C5. `plan.ts` mixes data and generators (P3, S)

`plan.ts` is already the best example of a config file here (constants, asset table, lot sequences, camera views). It also holds the algorithms that turn them into lots: `run`, `crossRun`, `buildFences` (136-308). Splitting into `plan.ts` (data) and `layout.ts` (generators) would make each one easier to read. Low risk, low value. Do it only if one of the two grows.

### C6. Proposal

```
game/app/city/config/
  player.ts     hp, speeds, eye height, radius, start pose, fov, key bindings
  weapons.ts    PISTOL: stats, viewmodel offsets as tuples, effect sizes
  enemies.ts    one entry per enemy type (see section 5)
  render.ts     sky, fog, lights, bloom, shadows
  world.ts      street palette, lamp spacing, light pool sizes
```

Rules for these files:

- Plain data: numbers, strings, tuples. No `THREE` objects in config. Turn tuples into vectors where they are used.
- `as const` or `satisfies` so typos fail at compile time.
- Name the unit in the key or a comment (`walkSpeed` m/s, `shotInterval` s). The existing code already does this well. Keep it.
- No JSON, no loader, no runtime schema. Plain TypeScript objects are enough, and match "keep code simple" in `AGENTS.md`.
- Phase 6 (upgrades) will want a *derived* value, for example `damage = base * upgrades`. Keep base numbers in config and compute the final value in one function. Do not mutate the config objects.

**Risk.** Low. The risk is moving a number and changing behaviour by accident. Do it as a pure move first (same values), and check by diff.

**Optional, later:** a dev-only tuning panel (for example `lil-gui`) to change numbers live. It needs a new dependency, so it only makes sense once config is in one place and balancing starts (roadmap phase 12). Not recommended now.

---

## 2. Repeated code that should be shared

### R1. Tracers (P1, S)

`weapon.ts` 110-113, 158-167 and 365-381 do the same thing as `police.ts` 89-92, 126-135 and 322-337: a pooled thin box stretched from tail to head, moving at a fixed speed. Only the width, colour, speed and length differ.

**Do:** `fx/tracers.ts` with a factory that takes `{ world, width, color, speed, length }` and returns `add(from, to)`, `update(dt)`, `dispose()`.

### R2. Synthesised audio (P1, S)

`weapon.ts` 201-244 and `police.ts` 99-124 each create their own `AudioContext`, resume it, wrap everything in `try/catch`, build a decaying noise buffer, and close the context in `dispose`. Result: two audio contexts, and any new sound (reload, hit, explosion, car) would add a third copy.

**Do:** `core/audio.ts` with one shared context and a few helpers: `noiseBurst({ duration, decay, filter, gain })`, `tone({ type, freq, ... })`, and a distance attenuation helper (the enemy shot already does the math at `police.ts:116-118`). The context is created on the first user gesture and closed once, by the owner of the game.

### R3. Disposing Three resources (P1, S)

- `weapon.ts` 468-476 and `police.ts` 409-417 are the same block, line for line: traverse meshes, dispose geometry, dispose every texture found on every material, dispose the material.
- `street.ts:279` `disposeGroup` does geometry and materials but **not textures**, and it is what `CityAvenue.tsx` uses for the street, the neon and the loaded GLBs (443-459).
- `AGENTS.md` §5 requires disposal in cleanup, so this is a rule, not a preference.

**Do:** one `disposeObject(root)` in `core/three-utils.ts` that handles geometry, materials, textures, and skeletons (see X3). Replace all four copies.

### R4. Small math helpers (P1, S)

- `rand`: `weapon.ts:53` and `police.ts:74`.
- `mulberry32`: `neon.ts:13` and `BuildingCollapseDemo.tsx:60` (skimmed). `AGENTS.md` §6 asks for a seeded RNG for repeatability.
- Wrapped angle difference: `weapon.ts:299` and `police.ts:257` (`turnToward`).
- `easeInOut`: `weapon.ts:54`.

**Do:** `core/math.ts`. All of these are pure functions, which also makes them the easiest first targets for tests (T1).

### R5. Canvas textures (P2, S)

`glowTexture` lives in `weapon.ts:56` and `police.ts` imports it from there (line 6), so an enemy depends on the weapon file for a texture. `neon.ts` has `radialTexture` and `shaftTexture` (188-212), which are the same idea, and the demo has `makeDustTexture`.

**Do:** `core/textures.ts`. Removes the enemy-imports-weapon dependency.

### R6. The `{x, y, z, sx, sy, sz}` shape (P3, S)

The same box description exists as `Box` (`street.ts:36`), `Glow` (`neon.ts:10`), `Fence` and `Wall` (`plan.ts:266` and `316`, identical to each other) and `Rect` (`fps.ts:12`). `CityAvenue.tsx` converts fences and walls to rects at 168-171 and building boxes at 372.

**Do:** one `Footprint` type and one `rectFromCentre`. Small clean-up.

### R7. Collision helpers in the wrong file (P1, S)

`Rect`, `rectFromCentre` and `resolveCircle` are in `fps.ts` (12-51), the player walker. `police.ts:4` imports them from there. An enemy should not depend on the player's movement file.

**Do:** `core/collision.ts`. The file holds pure functions. Navigation did not end up here: the road-graph pathfinding is in `enemies/nav.ts` (E5, phase A).

### R8. Same start pose and the same "reset" call in several places

The start pose (C3) is written twice. `police.reset()` is called from three places (`CityAvenue.tsx` 205, 222, 387), and the third exists only to cover "the model was still loading". A single `game.start()` that waits for assets would remove the special case (see G4).

### R9. Removing hitboxes from the shared target array

`police.ts` 199-206 (remove enemy) and 392-396 (kill enemy) repeat the same `indexOf` + `splice` loop. The shared `hitTargets` array is also mutated by `CityAvenue.tsx` (buildings, street, ground) and read by `weapon.ts` and `police.ts`. Four owners for one array.

**Do:** give the array one owner (see R10/R11 and section 4, P3): a small `HitWorld` with `addStatic`, `addDynamic`, `remove`, and separate lists for world geometry and enemy hitboxes. That also removes the layer trick below.

### R10. Untyped `userData` bag (P2, S)

`{ enemy, part, noDecal }` is written at `police.ts:172, 175` and read at `weapon.ts:278` and `police.ts:382-384`. Nothing checks it. A typo gives a silent miss.

**Do:** a typed `HitTag` (`{ kind: "enemy", enemy, part } | { kind: "static" }`) plus `getHitTag(object)`. A `WeakMap<Object3D, HitTag>` is an alternative that keeps `userData` clean.

### R11. Layer 1 is a magic number (P2, S)

`weapon.ts:192` does `raycaster.layers.enable(1)` and `police.ts:177` does `h.layers.set(1)`. If one changes, the other breaks silently. The number is explained only in a comment.

**Do:** `const LAYER = { world: 0, enemyHitbox: 1 } as const` in one place. Or drop layers and use two arrays (R9). Pick one.

### R12. HUD in one JSX block (P3, S)

`CityAvenue.tsx` 500-540 holds crosshair, ammo, health bar, death screen and the start overlay inline. Extract `Crosshair`, `AmmoCounter`, `HealthBar`, `DeathScreen`, `StartOverlay` as small components. This also fixes the low-health threshold repeated three times (C3).

---

## 3. `CityAvenue.tsx` (553 lines)

### G1. One effect does everything (P1, L)

The `useEffect` runs from line 128 to 464, 336 lines. It owns:

1. renderer, composer, bloom and resize (142-149, 323-346)
2. lights and the ground plane (267-296)
3. building the street, neon and light pools (299-321)
4. asset loading and placing buildings (353-404)
5. orbit camera and FPS mode switching (151-165, 211-237)
6. input handlers for mouse and keyboard (238-265)
7. player health, death, restart and hit feedback (175-207)
8. the game loop (406-428)
9. cleanup of everything above (430-463)

The cleanup alone is 30 lines that have to mirror the setup by hand. Adding enemy types or a second weapon means touching this file every time.

**Do:** split by responsibility, not by size:

```
world/renderer.ts   renderer + composer + bloom + resize + dispose
world/lighting.ts   hemisphere, sun, point lights, ground plane
world/lots.ts       stripGroundSlab, trimBelow, placeLot (now at the top of CityAvenue.tsx, 44-109)
game/game.ts        owns player, weapon, enemies, input; one update(dt); start/restart/dispose
game/hud-store.ts   the small bridge between the game and React (see G2)
CityAvenue.tsx      mounts the canvas, creates the game, renders the HUD
```

The component should be about 100 lines: create the game in the effect, dispose it in the cleanup, render HUD from the store.

### G2. Imperative bridge through refs and a window global (P1, M)

`viewRef`, `wallsRef`, `modeRef` and `restartRef` (113-124) are functions copied out of the effect so buttons can call them. `window.__avenue` (392) does the same for tests. React state (`hp`, `dead`, `ammo`, `locked`, `mode`) is a second copy of values that also live as local variables inside the effect.

**Do:** the effect creates a `game` object and stores it in one ref. Buttons call `game.setView(...)`, `game.restart()`. For state that the HUD shows, a tiny store (`subscribe` + `getSnapshot`, read with `useSyncExternalStore`) replaces the many `setX` callbacks. No library needed.

### G3. Duplicated state and a typing workaround (P1, S, comes free with G1/G2)

`hp`, `dead` and `mode` exist both as local `let` variables and as React state. The cast `(mode as Mode) === "fps"` at line 387 exists only because TypeScript narrowed the local `mode` inside an async block. It is a symptom, not a bug. Once `mode` lives in the game object it disappears.

### G4. Start-up order (P2, S)

Weapon and police models load after the city and `police.reset()` has to be called again if FPS mode started while the model was loading (387). A single `game.ready` promise (assets loaded) and `game.start()` would remove this special case and the duplicated reset calls (R8).

### G5. Sequential loading (P3, S)

The loop at 356-363 awaits each GLB one after the other, then the weapon, then the police. They are independent, so `Promise.all` would load them in parallel. **Not measured.** The saving depends on file sizes and caching, so measure the "Loading avenue…" time before and after.

### G6. `window.__avenue` ships to production (P3, S)

The type is declared inline on one very long line (`CityAvenue.tsx:32`) and the object is installed unconditionally (392). It is how the browser tests in this project work (teleport, read enemy state, read hits), so it should stay, but:

- move the type and the installation into `game/debug.ts`;
- install it only when `process.env.NODE_ENV !== "production"`, or behind `?debug`;
- keep the same shape so the existing test approach still works.

### G7. Input handling (P2, S)

Mouse and keyboard handlers are written inline in the component (238-265) and in `fps.ts` (74-114). One `input.ts` that owns pointer lock, key state and mouse buttons, and exposes "is pressed" and "just pressed", would serve movement, weapon and any future action (reload, interact, vehicle enter). Key bindings go to config (C3).

---

## 4. Player

Today there is no "player" object. The player is a camera, plus a few variables in a React component.

### P1. A `Player` that owns health, damage and death (P2, M)

Now: `hp`, `dead`, `hurtT` are local variables (175-179). `onPlayerHit` (186-197) subtracts damage, updates React state, unlocks the pointer and stops aiming. The enemy calls this callback and reads the player's position from the camera (`police.ts` 279-281, 229).

**Do:** a `Player` class (or factory) that holds:

- data: `maxHp`, `hp`, `alive`, position, eye height, radius
- rules: `takeDamage(n)`, `reset()`
- events: `onDamage`, `onDeath` (a plain callback list, no library)
- for enemies: `chestPosition()` so enemies stop knowing the camera

Enemies then depend on a small `Target` shape (`position`, `chestPosition()`, `alive`, `takeDamage()`), not on `PerspectiveCamera`. The same shape works for a future car or a decoy, which helps phase 8.

### P2. Split `fps.ts` three ways (P2, M)

`fps.ts` (147 lines) mixes input, movement and collision:

| Part | Where it goes |
|---|---|
| `Rect`, `rectFromCentre`, `resolveCircle` | `core/collision.ts` (R7) |
| key state, pointer lock, mouse buttons | `player/input.ts` (G7) |
| WASD to movement, run, eye height, clamp | `player/movement.ts` |

`PointerLockControls` can stay inside `input.ts`. It is the camera rotation owner.

### P3. Weapon-to-damage wiring (P2, S)

Now `CityAvenue.tsx` 245-250 calls `weapon.fire()`, then `weapon.lastHit()`, then `police.hit(...)`, then sets the hit-marker variables. The glue is in the UI component and knows about `police` specifically. Cars (phase 8) would need another branch.

**Do:** `weapon.fire()` returns the hit (or `null`). One `applyDamage(hit, amount)` looks at the `HitTag` (R10) and calls `takeDamage` on whatever was hit. The component only reacts to a "hit confirmed" event to flash the marker. `lastHit()` can stay as a test hook, or go away once `fire()` returns the hit.

### P4. Where the player's weapon and aim state live

`weapon.aim`, `weapon.canFire` and the pointer-lock check are connected by closures in `CityAvenue.tsx` (180, 253-256). When `Player` exists it should own the weapon and decide `canFire` (`alive && locked`). The weapon should not receive a callback that reaches back into the UI.

---

## 5. Enemies

`police.ts` is 422 lines and holds eight different jobs:

1. loading the model and working around its material format (341-370)
2. building one enemy: clone, hitboxes, flash (138-197)
3. animation choice and cross-fade (209-221)
4. decisions: chase, stop, shoot, look (278-315)
5. shooting: line of sight, hit chance, tracer, sound (226-254)
6. health, damage, death and fall animation (267-273, 381-397)
7. squad management: count, spawn position, respawn timer (371-380, 188-190)
8. effects and audio (99-135, 317-337)

### E1. Split by job (P2, L)

```
enemies/
  types.ts        EnemyType: data only (see E2)
  enemy.ts        one enemy's state and rules: hp, takeDamage, die, cooldowns
  brain.ts        decisions: given (enemy, target, world) -> {move, face, shoot}
  view.ts         mesh, mixer, clips, hitboxes, muzzle flash; no gameplay rules
  squad.ts        spawn, respawn, count, positions (a "spawner" in later phases)
  load-skinned.ts model loader incl. the specular-glossiness workaround (E6)
```

The goal is that `brain.ts` can be read and tested without Three.js (it only needs numbers and a few small interfaces), and `view.ts` can change without touching rules.

### E2. Enemy types as data (P2, S, part of E1)

What an "enemy type" needs, all of which is hard-coded for the officer today:

- model URL, target height, clip names for walk, idle, fire-walk, fire-idle (the strings are already in `police.ts` but typed as plain `string` in the maps)
- muzzle offset, hitbox sizes
- stats: health, head multiplier, walk speed, stop distance, fire range, shot interval, damage
- hit-chance curve (base, falloff, min)
- sounds

With this, a SWAT unit, a drone or a soldier (roadmap 7 and 9) become new entries in `config/enemies.ts` plus, where behaviour differs, a different brain. **Do not build a plug-in system.** A table of types and one function per brain is enough.

### E3. AI as explicit states (P3, S)

**Done in enemy AI phase B.** `Enemy.state` is `chase`, `engage` or `idle`, set every frame by `think` (`brain.ts`) with a plain switch; the animation clip is derived from it (`Enemy.clip()`), and strafing and flanking are part of those states. Take-cover, flee, melee or reload would be new states in the same switch.

### E4. Depend on a target, not on the camera (P2, S)

See P1. Today enemies use `camera.position` for distance, facing and aim.

### E5. Line of sight and navigation (P2, M)

- The shot line-of-sight ray (`squad.ts` `tryShoot`, formerly `police.ts:235`) still tests against **every** solid target, including the full-resolution building meshes. The buildings are also available as 2D rectangles (`rects`), and `nav.ts` `hasLineOfSight` is that cheap segment-vs-rectangle test; the brains already use it to decide where to walk. Using it for shots too would be slightly less exact (no windows, no lamp poles). See X1 for the cost reasoning. (Done in phase A: navigation. Open: the shot ray.)
- Pathfinding exists since enemy AI phase A: `nav.ts` is a road graph (junction centres, Dijkstra), not a grid, because the map is a few straight roads. Enemies follow the junctions while the target is out of sight, walk straight when it is in sight (2D line of sight), and `resolveCircle` is still the safety against buildings. A stuck enemy repaths, and after two failed checks the squad respawns it. A target that is on the same road but out of sight (in an alley, behind a fence) has no junctions to follow: the brain walks along the road to the point level with the target (phase B, `roadPoint`) and the stuck check gives him up if the target stays hidden. A grid would only be needed if the map stops being road-shaped.
- Hit chance uses `Math.random()`. For repeatable tests, the brain should take an injected random function (R4, T1).

### E6. The specular-glossiness workaround is model-specific (P2, S)

`police.ts` 341-364 reads `KHR_materials_pbrSpecularGlossiness` from the GLB JSON and sets the diffuse texture by hand, because this three.js version no longer supports it. Models downloaded from Sketchfab will often have the same extension. Move the workaround to a reusable `loadSkinned(url, options)` so the next enemy model gets it for free, and so the officer's file does not carry loader details.

### E7. Allocations in the update loop (P3, S)

`police.ts:287` creates an object per enemy per frame, `:240` a `Vector3` per shot, `:134` a clone per tracer. At 2 enemies this is nothing. At 30 enemies it adds garbage-collector work. Reuse temporary objects. Do it while splitting the file, not as its own task.

### E8. Naming (P3, S)

`police.ts` and `POLICE`, `PoliceHit`, `Police` are officer-specific names for what will become a generic enemy system (roadmap 7-9). Rename when splitting (E1). Keep the officer as the first entry in the type table.

### E9. Waves are not built, and should not be yet

The current "slot respawns itself after 5 s" is a placeholder for phase 5. Do not grow it into a wave system now (`AGENTS.md` rule 7). When phase 5 starts, `squad.ts` becomes the place for a spawn director.

### E10. Scale limits to measure before phase 5 (P2, M)

Each officer is a separate skinned clone: 3 meshes, 58 bones, its own animation mixer, `frustumCulled = false` so it is always drawn. Two is trivial. Waves of 20-50 may not be. Skinned meshes cannot be instanced like the street lamps, so the options are a cap, a simpler distant representation, or a lower bone count. **Not measured.** Spawn 30 officers in the existing test setup and read the frame time before deciding anything.

---

## 6. Weapon

### W1. Split `weapon.ts` (P2, M)

482 lines, five jobs:

| Job | Lines | New home |
|---|---|---|
| ammo, reload, cooldown, aim state | 170-199, 246-284 | `weapons/weapon.ts` (pure logic, easy to test) |
| viewmodel pose: bob, sway, recoil, draw, reload dip | 286-351 | `weapons/viewmodel.ts` |
| hitscan: ray from the camera, what it hit | 268-280 | `weapons/hitscan.ts` (shared pattern with enemies, see below) |
| world effects: tracers, decals, sparks, flash, lights | 103-167, 353-398 | `fx/*` (R1) |
| model loading and rigging, audio | 401-426, 201-244 | `weapons/viewmodel.ts`, `core/audio.ts` (R2) |

The enemy shot (`police.ts` `tryShoot`) and the player shot do almost the same thing: cast a ray, check what is in the way, draw a tracer, play a sound. A shared `hitscan` helper is reasonable. Do not force a single shot function. The player uses the screen centre and the enemy uses a chance roll.

### W2. A second weapon (do not build yet)

`PISTOL` is read directly (`CityAvenue.tsx:119` for the HUD, `weapon.ts` throughout) and semi-auto firing is assumed. A second weapon needs `WeaponDef` (stats, fire mode, viewmodel offsets, model URL, sounds) and a way to switch. **That should wait for the second weapon.** Doing C2, R1 and R2 first means the later step is small.

---

## 7. Evaluation: should enemies use ECS (bitECS)?

**Short answer: no, not now.** Do the separation in sections 4-6 first. Revisit when the triggers at the end of this section are met. This is a recommendation, not a decision. It is the user's call.

### What ECS would give

- **Separation of data and behaviour.** Components are plain data (`Health`, `Position`, `Target`, `Weapon`, `Faction`), systems are functions over them. That is exactly the separation asked for in this review.
- **Reuse across kinds of things.** Roadmap phase 8 says cars take damage and explode. A `Health` component and a `Damage` system could serve the player, officers and cars without any class hierarchy.
- **Many similar entities.** If waves reach dozens or hundreds, tight loops over typed arrays are cheap and cache friendly. Debris from destructible buildings (hundreds of rigid bodies in the demo) is the strongest case, though that code is in a separate demo scene today.
- **Lifecycle in one place.** Adding or removing an entity (spawn, death, respawn) is one operation, not several lists to keep in step (compare R9).

### What it would cost here

- **Most of an enemy is not plain data.** An enemy owns an `Object3D`, an `AnimationMixer`, animation actions, hitbox meshes and a sprite. bitECS stores numbers in typed arrays. The Three objects would sit in a side `Map<entityId, ...>`, so every system that touches the visible enemy needs the lookup. The result is a hybrid, not a pure ECS.
- **The bottleneck is not the logic.** At 2 to 30 enemies the AI loop costs nothing. The expensive parts are skinned-mesh rendering (E10) and raycasts against building meshes (X1). ECS fixes neither.
- **A new dependency and a new style.** `AGENTS.md` rules 6 and 7 say not to add dependencies or build complex systems for problems that do not exist yet. The existing code is closure-based factories (`createWeapon`, `createPolice`) with simple data.
- **Typing and debugging.** Entity ids replace objects, string clip names and state values become integers, and stepping through logic is harder. Disposal of Three resources needs explicit "on remove" handling per component.
- **Version risk.** bitECS changed its API between 0.3 and 0.4 (queries, component registration, relations). Check the current docs before any spike. Nothing in this document depends on its details.
- **Team size.** For one developer working with an AI assistant, plain classes and functions are faster to read and change.

### The middle path (recommended)

Structure the enemy code so an ECS migration is mechanical later, without adopting the library now:

- Enemy **state as a plain record of numbers** (`hp`, `x`, `z`, `yaw`, `shootT`, `state`), separate from the view (E1).
- Behaviour as **functions over an array of enemies** (`updateMovement(enemies, dt)`, `updateShooting(...)`), not methods that hide state. This is "ECS-lite".
- Anything shared between kinds of things (player, officer, car) goes behind small shapes like `Target` and `Damageable`.

If bitECS is adopted later, the data record becomes components and the functions become systems, with little rewriting.

### Triggers to revisit

Reopen the decision if any of these happens:

1. more than about 50 enemies alive at once;
2. several kinds of things (enemies, cars, debris, projectiles) need the same health and damage handling and `Damageable` is not enough;
3. the frame profiler shows JavaScript game logic, not rendering or raycasts, as a main cost;
4. replay, save or network sync needs the whole game state as plain data.

### Optional spike (not recommended before phase 5)

If curiosity or the triggers push for it: a branch that moves only **projectiles and tracers** or **debris** to bitECS, with a fixed success criterion (for example "N entities at a measured frame time versus the class version", plus "number of lines changed in systems and in view code"). Keep it away from the officer, which is the hardest case.

---

## 8. Performance and lifecycle

### X1. Raycasts against full building meshes (P2, M)

`weapon.ts:270` and `police.ts:235` call `intersectObjects(targets, true)`. `targets` contains the whole building models (thousands of triangles each, 30+ buildings), the street and the ground. Three.js skips meshes whose bounding sphere the ray misses, but every shot that hits or grazes a building tests triangles. Each enemy adds a shot about every 0.8 s. With 20 enemies this may stutter. **Not measured**; it was not visible with 2 enemies.

**Options, cheapest first:** (a) 2D rectangle line-of-sight for the enemies' shots (`nav.ts` `hasLineOfSight` already exists and the brains use it for movement, not for shots); (b) invisible low-poly collision proxies for buildings, used for shots; (c) `three-mesh-bvh` (a new dependency) for exact and fast triangle raycasts. Option (a) first. Measure before (b) or (c).

### X2. Light pool bookkeeping (skip)

`neon.ts:154,165` sorts the full lamp list every 0.2 s and `glowBoxes` allocates per item at build time. Both are small. Listed so nobody wastes time on them.

### X3. Probable GPU leak with respawns (P2, S, verify first)

`police.ts` `remove()` (199-207) removes the root, removes hitboxes, stops the mixer and uncaches the root. It does not dispose the clone's `Skeleton`. A skinned mesh makes a bone texture on the GPU the first time it is drawn, and it is freed by `skeleton.dispose()`. Every respawn would leave one behind. The leak is small per officer, but it grows each time one dies. **Not verified.** Check `renderer.info.memory.textures` before and after a few kill-respawn cycles. If it grows, the fix goes into `disposeObject` (R3).

### X4. Variable time step

Movement, AI and shooting use a variable `dt` capped at 0.05 s. Fine for now. If replays or exact tests are needed, a fixed step (AGENTS §6 already uses 1/60 for physics) would be the way.

---

## 9. Tests and housekeeping

### T1. No automated tests (P2, M)

All verification so far is manual, in the browser, through `window.__avenue`. Several pieces are pure and cheap to test, and `bun test` is built into Bun, so no dependency is needed:

- `resolveCircle` (circle against rectangles, the "centre inside the rectangle" branch included)
- `turnToward` and other angle helpers
- hit-chance curve
- weapon ammo state (fire, empty click, reload, cancel on put away) once separated (W1)
- `plan.ts` invariants: no lots overlap, every gap has a fence, `FENCES` stay inside `WALLS`

This depends on R4 (shared math), R7 (collision file) and an injectable random function (E5).

### T2. `bun run lint` fails (P1, S)

Run on 2026-12-21. Exit code 1, 2 errors, both in `BuildingCollapseDemo.tsx`:

- `216:9` `fixedStep` is never reassigned, use `const` (`prefer-const`, auto-fixable)
- `920:62` comment inside JSX children (`react/jsx-no-comment-textnodes`)

Both existed before the police work and were not touched. `AGENTS.md` §4 asks for lint to pass before reporting a change as done, so a failing lint hides new problems. Fixing it is a few minutes. It is outside this document's scope to do it, so it is only listed.

### T3. `BuildingCollapseDemo.tsx` (skimmed only)

1,016 lines in one component, the same shape as `CityAvenue.tsx`. Its renderer setup (370-379) and resize handling (752) repeat the city version with a different exposure. If `world/renderer.ts` (G1) is built, the demo can use it. Read it properly before planning anything here.

### T4. Repository state

- The repository has **no commits** (`git log` says so). All files show as untracked. The police work cannot be "reverted" as a unit, so this review, and any refactor, should not start until the user decides what to do about the current version (this was explicitly left uncommitted).
- `game/.gitignore` does cover `/node_modules`, `/.next/` and `*.tsbuildinfo`. The root `.gitignore` only has `.claude/skills/`. Nothing to fix. Mentioned because `AGENTS.md` §2 asks that build output is never committed.

---

## 10. Suggested order

Each step leaves the game working, and each can be its own commit when the user asks for one.

1. **Housekeeping (T2).** Lint clean, so later checks mean something.
2. **Pure moves, no behaviour change (R1, R2, R3, R4, R5, R7).** Shared `fx/tracers`, `core/audio`, `core/three-utils`, `core/math`, `core/textures`, `core/collision`. Small and low risk. Verify with tsc, lint, build and the same browser test as before.
3. **Config extraction (C1 to C4).** Move numbers, same values. Diff-check.
4. **Typed hits and one owner for targets (R9, R10, R11, P3).** This makes later enemy and car work simpler.
5. **Split `CityAvenue.tsx` (G1 to G4, G6, G7, R12).** Biggest change. Do it before more gameplay lands in that file.
6. **Player (P1, P2, P4).** `Player`, `input`, `movement`.
7. **Enemies (E1, E2, E4, E5, E6, E8).** Split `police.ts`, enemy types as data, `Target`. Verify X3 here.
8. **Weapon split (W1).**
9. **Measure (X1, E10, G5).** 30 enemies, shot cost, load time, then decide on BVH, caps or parallel loading.
10. **Tests (T1)** can start after step 2 and grow with each step.

Steps 2-4 are mechanical and can be done in one sitting. Steps 5-8 are the structural ones. They are worth doing before roadmap phase 5, because waves will multiply enemy code and phase 8 will add cars.

## 11. What not to do

- Do not add a plug-in or dependency-injection system for enemy types or weapons. A data table and plain functions are enough (`AGENTS.md` rules 4, 6, 7).
- Do not build waves, extra weapons or navigation as part of the clean-up. Those are roadmap phases. The clean-up only prepares for them.
- Do not adopt bitECS as part of the clean-up (section 7).
- Do not rewrite working systems for style alone (`AGENTS.md` rule 5). Each item above is justified by repeated code, a real coupling, a rule in `AGENTS.md`, or an upcoming phase.

## 12. Decisions needed from the user

1. **Classes or factories?** The project uses closure factories (`createWeapon`). The request mentions classes. Proposal: classes for things with many instances and identity (`Player`, `Enemy`), factories for singleton systems (`fx`, `audio`, `Game`). Either is fine, but pick one rule.
2. **Folder layout.** The layout in sections 1-5 is a proposal. Confirm or change before any move, since it touches every import.
3. **Test hook in production (G6).** Keep behind `NODE_ENV`, behind `?debug`, or always on.
4. **ECS.** Confirm "not now, revisit at the triggers" (section 7), or ask for the spike.
5. **Order and appetite.** Which of steps 1-10 to take first, and whether the current police version should be committed as the baseline first.

## 13. What this analysis did not do

- Nothing was run except `bun run lint` (T2), `git log` and file reads. No profiler, no frame-time or memory measurement.
- X1, X3, E10 and G5 are reasoned from reading the code and from Three.js behaviour, not measured.
- `BuildingCollapseDemo.tsx` and the simulation page were only skimmed.
- Statements about bitECS are from general knowledge of the library. Its current API was not checked.
- Effort sizes are guesses.

## 14. Gameplay ideas for later

### Enemies flank a player who stays in cover (suggested 2026-12-24, wanted, not scheduled)

**Builds on:** the cover feature (README, "Cover"): enemy bullets stop at cars and the player can crouch.

**Problem.** Health comes back at 4% per second after 3 s without a hit (`PLAYER.regen`). A player crouched behind a car who never comes out can therefore wait out almost any fight.

**Idea.** After about 4 s in which an enemy's shots only hit the player's car, a few enemies walk around it to a place with a clear line, while the others keep firing.

**Notes.**

- Only some of them, or cover stops being worth anything. The limit belongs in `config/enemies.ts`.
- Reuse the search for a free place in `enemies/reposition.ts`, used when a car next to *them* blocks the shot. Here the car to get around is the one next to the player.
- Keep it in its own module, composed by the squad, not in `Enemy` or `Car`.
