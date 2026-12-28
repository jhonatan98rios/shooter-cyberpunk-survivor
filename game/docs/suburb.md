# The suburb: lore and art direction

Notes on the second map, from the author's brief (2026-12-28). Direction for models and textures; what is built is in the README.

## What it is

A neighbourhood that resists techno-feudalism, and a refuge for people who have little and will not give it up.

- On paper the houses are worth nothing. That is deliberate.
- The corporations want the land, for an industrial hub or a large luxury condominium. The people refuse to sell.
- So the area is run down and marginalised on purpose, until they leave. It lives as if under an economic embargo inside its own city.
- Water and power fail often. Garbage is not collected. The police do not go in. **Until now.**

## What it has to look like

| Theme | On the map |
|---|---|
| Inherited | Houses of our time, more than 50 years old, passed down through the family. Ordinary, nothing cyberpunk about their shape |
| Neglected from outside | Stains, worn paint, graffiti, skips full of garbage, old cars |
| Cared for from inside | Lived in and repaired, not ruins: grilles, a lamp at the door |
| No water, no power | A water tank on every roof; later perhaps improvised wiring, generators, lamps that fail |
| Pressure | The city's towers and corporate housing against low, wide houses |

The contrast with downtown is the point: low, wide, beige and handmade against tall, black and neon.

## Rules

- Flat slab roofs: the map is played on them. Whatever stands on a roof must leave room to run.
- No names or signs of real brands or other games. Graffiti is our own.
- No sun, moon or clear sky (nuclear winter).
- Every effect of downtown is still required on this map. Failing power must not become a reason for a flat, dark map.

## Models

| Model | Source | State |
|---|---|---|
| House 01: beige, wide, one floor, slab, water tank | `art/buildings/suburb_houses.py` | Approved, not in the game |
| House 02: the same in white, two floors, balcony over the porch | `art/buildings/suburb_houses.py` | Approved, not in the game |
| House 03: 4 m wide, 14 m deep, three floors that lean over the alley, the last one of bare brick | `art/buildings/suburb_houses.py` | Approved, not in the game |
| Market 01: Zé's market, a small shop that is no chain; he lives above it and sells to the neighbourhood | `art/buildings/suburb_houses.py` | Approved, not in the game |
| Workshop 01: Tonho's tires and repairs, the building of Market 01 in blue. The broken car half out of it is part of the model and cannot be stolen | `art/buildings/suburb_houses.py` | Approved, not in the game |

### Broken versions

`art/buildings/fracture_suburb.py` makes `public/buildings/<id>/collapse.glb` for each of them (`house_01`, `house_02`, `house_03`, `market_01`, `workshop_01`), in a Blender without a window. The game does not load them yet.

- The buildings are hollow, so they break into flat plates of wall and slab, 56 to 83 for each, not into solid blocks as those of downtown.
- Only walls, slabs, pillars and flat windows and doors stay, and the car of the workshop. One material with vertex colours.
- `suburb-models.test.ts` drops them with the physics of the game. All but house 01 need a `grip` of 0.15 in their `FallStyle`.
- The origin is the middle of the walls. The whole models have their front there: move them back by half their depth when they are exported.

Not started: textures and export of the whole models, graffiti, skips, garbage, old cars, other houses.
