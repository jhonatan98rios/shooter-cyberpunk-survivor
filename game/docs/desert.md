# The desert (level 3)

Status: **in development**. Third in the level menu, without an opening video yet. Also at `/city?map=desert&mode=fps`.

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
| 1 | Gangster, on foot | the ones of the suburb |
| 2 | Robot | not humanoid: a machine made for sand, on wheels or tracks, with machine guns bolted on. Low, on two tracks: slow and tough. It keeps its distance and goes around the player, its eye flares up and it beeps before each burst. Its back is weak. Model: `public/3D/desert/robot.glb` |
| 3 | Combat drone | the one the game has, unchanged |
| 4 | Urubu on a motorcycle | never gets off, has no gun, only tries to run the player over. The bikes cannot be stolen. Two looks are enough. It charges, misses whoever steps aside, dashes or jumps, rides on and turns around far away; ruins and parked cars stop it. Headlight and engine warn of it |
| 5 | Boss | the only giant robot: a hacked bulldozer that drives itself, with machine guns and slabs of facade as armour. Old, rusty and monstrous: tracks and blade are gigantic, out of all proportion to its tiny cab (`public/3D/desert/boss.glb`, 18 × 15 m). Both come from `art/desert/build_robots.py`. It has to be destroyed to win |

Whoever came at an earlier star keeps coming, in smaller numbers (`game/places.ts`). The machines are in `machines/`, their numbers in `config/machines.ts`. Until the boss exists, gangsters on foot stand in for it. Two more packs of Urubus are only there to be seen: they circle outside the line (`maps/desert/riders.ts`, models by `art/desert/ride.py`).

A few old cars stand around, left behind in the evacuation. A motorcycle for the player may come one day, not now.

## The map

- Very wide, simple dunes. The wind blows from the city, so every dune has a long back towards it and a steep face away from it.
- Ruins stand in groups with flat ground between the dunes around them, so there is always cover in reach.
- They are copies of the buildings of the game, cut down and half buried (`art/desert/build_ruins.py`). The originals stay as they are. **No LEDs, signs or lit windows on them.**
- The line closes the map on all sides. The city is several kilometres behind it.
