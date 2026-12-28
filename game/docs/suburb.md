# The suburb: lore and art direction

Notes on the second map, from the author's brief (2026-12-28). Direction for models and textures; what is built is in the README.

## What it is

A neighbourhood that resists techno-feudalism, and a refuge for people who have little and will not give it up.

- On paper the houses are worth nothing. That is deliberate.
- The corporations want the land, for an industrial hub or a large luxury condominium. The people refuse to sell.
- So the area is run down and marginalised on purpose, until they leave. It lives as if under an economic embargo inside its own city.
- Water and power fail often. Garbage is not collected. The police do not go in. **Until now.** In the game: gangs alone with 1 and 2 stars, the police on top of them from the third (`docs/bestiary.md`).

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
| House 01: beige, wide, one floor, slab, water tank | `art/buildings/suburb_houses.py` | In the game |
| House 02: the same in white, two floors, balcony over the porch | `art/buildings/suburb_houses.py` | In the game |
| House 03: 4 m wide, 14 m deep, three floors that lean over the alley, the last one of bare brick | `art/buildings/suburb_houses.py` | In the game |
| Market 01: Zé's market, a small shop that is no chain; he lives above it and sells to the neighbourhood | `art/buildings/suburb_houses.py` | In the game |
| Workshop 01: Tonho's tires and repairs, the building of Market 01 in blue. The broken car half out of it is part of the model and cannot be stolen | `art/buildings/suburb_houses.py` | In the game |
| Mansion 01: the house of the drug boss at the end of the street, 30 × 28 m with its forecourt | `art/buildings/suburb_houses.py` | In the game |

The drug boss is not an enemy in the game, at least for now. His house is built like its neighbours, slabs and plaster, with a lot of money on top: black stone, gold, a pool on the roof. It is painted every year, and water and power never fail there. A lookout of sandbags, cameras and slits for windows say what he lives from; the gate stands open. The golden jaguars are there because animals are close to legends in this world.

### Broken versions

`art/buildings/fracture_suburb.py` makes `public/buildings/<id>/collapse.glb` for each of them (`house_01`, `house_02`, `house_03`, `market_01`, `workshop_01`, `mansion_01`), in a Blender without a window.

- The buildings are hollow, so they break into flat plates of wall and slab, 56 to 83 for each and 105 for the mansion, not into solid blocks as those of downtown.
- Only walls, slabs, pillars and flat windows and doors stay, the car of the workshop, and the columns, gate posts and pool of the mansion. One material with vertex colours.
- `suburb-models.test.ts` drops them with the physics of the game. All but house 01 have a `grip` of 0.15 in their `FallStyle` (`FOLDS_HIGH`), or their pieces would slide across the street.
- The origin is the middle of the walls, as in the whole models.

### Whole versions in the game

`art/buildings/export_suburb.py` bakes a building of `suburb_houses.py` into `public/3D/suburb/<id>.glb`, in a Blender without a window; then `art/textures_to_webp.py` makes its textures lighter.

- Two meshes, so two draw calls for all the houses of a kind: `Body`, with one set of textures (colour 2048 px, glow 1024 px, roughness and metal 512 px), and `Details`, the grilles, frames, pipes and cables, with vertex colours.
- The glow holds the lamps and the light they throw on the walls around them, so a lit porch costs no light source and looks the same on every quality tier.
- The light version is not a file: past `lodDistance` the game leaves out the small pieces of `Details` by itself.
- After a change to `suburb_houses.py`, export the whole model and the broken one again. The sizes in `ASSETS` are checked by `suburb-models.test.ts`.

### Where they stand

One market, one workshop, one grocery with neon; the three houses repeat. The market is on the north street close to the start, the workshop on the inner side of the south street, the grocery 37 m farther east across that street. The mansion closes the west end, the housing block the east one.

The way up the mansion is over a wing (3.5 m), then the main roof (6.5 m), then the third floor (9.6 m). `ASSETS.mansion_01.solids` cuts the main roof into four parts around the third floor, because the enemies jump from one roof to another only where they lie side by side. The portal is solid for people, as the porches are: whoever got under the balcony could jump through it.

### Garbage

| Model | Source | State |
|---|---|---|
| Skip 01: a skip that overflows, for the parking strip | `art/props/suburb_trash.py` | In the game, 4 of them |
| Pile 01: bags around a dead fridge, for the sidewalk | `art/props/suburb_trash.py` | In the game, 16 of them |

The city stopped the collection on purpose. Its notice is on the skip (COLLECTION SUSPENDED, THIS AREA IS NO LONGER SERVED), and the people have painted their answer under it: WE STILL LIVE HERE.

- Baked by `art/buildings/export_suburb.py` like the houses, with a colour texture of 1024 px. The words are part of `Details`, so they stay sharp. The glow texture is black: it is there because the light tiers keep the textures of what glows only.
- The places are a list in `maps/suburb/garbage.ts`. `garbage.test.ts` keeps them clear of parked cars, the lane of the police, lamps, crossings, ways on foot, and neon lights, which burn them out from closer than 3 m.
- Nothing breaks them, and they are not lots (`CityMap.props`). Their solids are ledges: the player can stand on them with the super jump, enemies walk around them.
- They are cover: whoever crouches behind one cannot be seen from the middle of the street. Enemies walk to a place from which they can see him (`aroundLow` in `enemies/brain.ts`).

### Old cars

| Model | Source | State |
|---|---|---|
| Old car 01: a faded blue sedan of no brand, 4.2 × 1.7 m | `art/props/suburb_cars.py` | In the game: `public/3D/cars/old_car_01.glb` and its wreck |
| Old truck 01: a faded green pickup of no brand, 4.9 × 1.8 m | `art/props/suburb_cars.py` | In the game: `public/3D/cars/old_truck_01.glb` and its wreck |

They are older than their owners and still run, because somebody repairs them: a door from another car, plastic for the window that broke, a bumper on a wire. The drums on the roof are for water, which the neighbourhood fetches itself. NOT FOR SALE is about the car and about the land. The truck belongs to BLOCK 9 LIGHT CO., the power company the neighbourhood made for itself: a generator, a drum of cable and a solar panel in the bed, two lamps for work in the dark, and STILL ON on the tailgate. Each wheel is an object of its own, so a car can stand there or be made to drive.

In the game (`OLD_CAR` and `OLD_TRUCK` in `config/cars.ts`): 12 old cars and 6 old trucks take 18 of the 20 parking places, sports cars the other two (`maps/suburb/parking.ts`). They are stolen, driven and blown up like any other. The car is slower than a sports car (90 km/h), lighter, and has 450 health instead of 800. The truck is heavy (2.1 t, 750 health), takes long to get going and pushes the others away.

Looks: three colours each (car: blue, mustard, white; truck: green, red, navy), with their load and without, so six of a type in a row are all different. The words come and go with the load: without it, it is just somebody's car. A load is solid, and one can stand on it. A colour is only one more texture (`SKINS` in the script, `CarType.skins`), with its rust in other places, and the load is one mesh of the model (`LOADS`, `CarType.load`). A wreck has no colour of its own and is the same for all.

To make them again: `art/buildings/export_suburb.py -- OldCar01` (or `OldTruck01`), then `art/textures_to_webp.py` on the GLB. The wrecks: `art/cars/build_wreck.py -- export old_car old_truck`, which takes the shell from the script of the model and not from the GLB.

Not started: graffiti, other houses.
