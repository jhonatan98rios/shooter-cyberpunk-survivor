# The desert (level 3)

Status: **in development**. Third in the level menu, with its opening video (`public/cutscenes/desert.v1.mp4`). Also at `/city?map=desert&mode=fps`.

## What it is

The desert is not another place. It is the side of the city that was evacuated, on the far side of the line where the police and the state stop. The sand is the city itself, ground down. What still sticks out of it are its last buildings.

The city stays the main character: its skyline fills the horizon from every part of the map, enormous, lit and out of reach. It is also what lights the dunes. There is no sun and no moon (nuclear winter, covered sky).

## Lore

- **The evacuation.** After the war the wind on this side of the city turned radioactive and wore everything down many times faster than it should. The city moved the people out, cut the power and put up the line: posts with a cable and a red warning light. Nobody guards it.
- **The sirens** announce a storm. Officially: a radiation alert.
- **The robots** that worked here were hacked, all of them. They loot, and they kill whoever comes in.
- **The Urubus** did that: hackers for hire on motorcycles, scavengers named after the bird that comes for what is dead. The name stays in Portuguese in every language. What they dig up is bought by the city, no questions asked. Their camps, a fire in a barrel among the ruins, are the only warm light out here.
- **The player** runs here because nobody follows him across the line.

Keep the word "netrunner" and its translations out of it: another game owns that.

### Ending (spoiler)

What the wind really is belongs to the ending video, and to nowhere else. Nothing on the map, in the menu or in any text may hint at it: until then the official version is the only one. Proposed truth: the city blows its own toxic air out here with giant fans.

## Who comes

One new kind per star. No police, no patrol cars, no police helicopter, no rain.

| Star | Enemy | Notes |
|---|---|---|
| 1 | Urubu on a motorcycle | never gets off, has no gun, only tries to run the player over. Shot, he falls off and the motorcycle stays (see below). Two looks are enough. It charges, misses whoever steps aside, dashes or jumps, rides on and turns around far away; ruins stop it, and so does a parked car he runs into: it knocks him over, and if he lives he lifts the motorcycle up and comes back. The player's own car or motorcycle he attacks, see below. Headlight and engine warn of it. On foot he is attacked by one at a time, see below |
| 2 | Robot | not humanoid: a machine made for sand, on wheels or tracks, with machine guns bolted on. Low, on two tracks: slow and tough. It keeps its distance and goes around the player, its eye flares up and it beeps before each burst. Its back is weak. Model: `public/3D/desert/robot.glb` |
| 3 | Combat drone | the one the game has, unchanged. In groups, on top of the machines on the ground |
| 4 | Gangsters, on foot | hordes of them: all five of the suburb, the weak and the strong together |
| 5 | Boss | the only giant robot: a hacked bulldozer that drives itself, with machine guns and slabs of facade as armour. Old, rusty and monstrous: tracks and blade are gigantic, out of all proportion to its tiny cab (`public/3D/desert/boss.glb`, 18 × 15 m). Both come from `art/desert/build_robots.py`. It has to be destroyed to win |

Whoever came at an earlier star keeps coming, in smaller numbers. How many may be alive (`DESERT_PLACES` in `config/enemies.ts`), without the drones, of which there are never more than 4:

| Stars | Urubus | Robots | Gangsters |
|---|---|---|---|
| 1 | 10 | | |
| 2 | 8 | 5 | |
| 3 | 7 | 6 | |
| 4 | 5 | 4 | 12 |
| 5 | 5 | 5 | 15 |

The machines are in `machines/`, their numbers in `config/machines.ts`. Two more packs of Urubus are only there to be seen: they circle outside the line (`maps/desert/riders.ts`, models by `art/desert/ride.py`).

How the Urubus attack depends on how the player gets around (`machines/rider-turns.ts` and `machines/rider-chase.ts`, numbers in `circle`, `turns`, `flank` and `flare` of `URUBU`):

- **On foot**, standing or running, they surround him: all ride the same way around him, 30 m away and evenly spread, and go with him. Only one at a time attacks, whoever waited longest and sees him, 3.5 s after the last one began. His headlight grows and his engine gets louder before he charges. Such a hit costs half as much again as in a car (`hit.onFoot`): two kill him at any star, so every charge has to be dodged.
- **In a car or on a motorcycle** nothing holds them back: all of them chase him. While he stands or drives slowly they charge whenever they can. From 29 km/h on they catch up, up to 115 km/h, and ride in two columns next to him, left and right. Every 2 s at most one from the front of a column attacks: his headlight grows, he opens out and throws his motorcycle against the side of the car, then the next one comes to the front. Whoever comes from ahead charges head on. Each hit, on whatever side, costs the vehicle health (`hit.damage`; on a motorcycle half of that, `hit.onBike`, but the player loses it too), shoves it a little and throws sparks. The Urubu sways, glances off and rides on: an attack of his own never knocks him over. The player gets rid of him by running into him, and only the player's own speed towards him counts (`machines/car-clash.ts`, numbers in `ram`): from 18 km/h on he falls and gets up again, from 50 km/h on he dies at any star and his motorcycle blows up. Steering into one who rides next to him, and does not attack yet, counts too: he falls, or dies if the car does 50 km/h. When he gets out, the nearest one who charges goes on and the others return to the circle.

It is the last level: its first star is harder than the third of the suburb (the ladder in `docs/bestiary.md`). On foot, where the Urubus take turns, that only holds from the second star on. On top of that everybody gets tougher with every star, from 1.2 times the health and 1.25 times the damage at the first to twice both at the fifth (`boost` of `DESERT_FOES`, `config/enemies.ts`). The boss has its own numbers.

### The boss

It comes 10 s after the fifth star, once. Bringing it down wins the map at once; surviving is not enough here. What it does is in `machines/boss-brain.ts`, how it looks and hurts in `machines/boss.ts`, all numbers in `BOSS` (`config/machines.ts`).

- **Blade:** it stops every shot from the front. The tanks at its back are the weak point, the cab takes a little more than the hull.
- **Charge:** it stands, lowers the blade, sounds its horn and runs straight on. It hardly turns meanwhile: step aside. A ruin in its way stuns it, and that is the moment for its back.
- **Turrets:** two machine guns at the sides, which whine before they shoot, and a heavy gun on top. Each has its own health and stays broken. The side guns do not reach across its own cab.
- **Ruins:** it does not fit between them and drives around (`BIG_NAV` in `maps/desert/plan.ts`). They are the place to breathe.
- **Half its health:** faster, shorter pauses, fire at the back, and three robots every 28 s.
- **End:** blasts all over it, then a big one that hurts whoever stands near.

A few old cars stand around, left behind in the evacuation.

### Stealing a motorcycle

An Urubu only leaves his motorcycle dead. What kills him decides what is left of it:

| He dies of | He | The motorcycle |
|---|---|---|
| a bullet, a blast, a hack | falls off | slides, lies there, and the player can take it |
| a car that runs into him, or he into it | is thrown off | blows up a moment later |

- It is exactly the same motorcycle, only the rider changes (`public/3D/desert/player_rider.glb`). Same key as for a car, same camera.
- At most 4 lie around; the oldest one out of his sight goes. They are in nobody's way.
- Shots hurt both, the player and the motorcycle. Out of health it blows up, and he dies with it. Smoke and flames warn of it, as on a car.
- A crash from 32 km/h on, into a wall, a car or an Urubu he runs into, throws him off and hurts him, and costs the motorcycle health. If it is still whole he can take it again. A weaker one only slows him down.
- He does not shoot while he rides, and the wheels do not turn: they are one mesh with the rest.

In the code it is a car of the fleet with `bike` in its type (`config/bikes.ts`): `cars/bike.ts` makes it lean, fall over and jump over crests, `cars/driving.ts` puts the player on it and throws him off, `machines/bikes.ts` draws it, with its light, sound and dust.

## The map

- Very wide, simple dunes. The wind blows from the city, so every dune has a long back towards it and a steep face away from it.
- Ruins stand in groups with flat ground between the dunes around them, so there is always cover in reach.
- They are copies of the buildings of the game, cut down and half buried (`art/desert/build_ruins.py`). The originals stay as they are. **No LEDs, signs or lit windows on them.**
- The line closes the map on all sides. The city is several kilometres behind it.
