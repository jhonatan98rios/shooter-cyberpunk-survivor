# Modular first-person hands

Status: **ten weapons are in the game**, with a selector. Their numbers still need balancing.

Source of the models: `art/viewmodel/build_viewmodel.py`. How to add one, step by step: `.claude/skills/viewmodel-weapons/SKILL.md` (that folder is not in git).

## Why replace `fps_hands.glb`

One pistol and two arms, frozen in one pose: no skeleton, about 13,000 triangles, six textures, 8 MB. Another weapon would need new arms.

## The idea

Three independent things. A new weapon only adds the last one.

| Part | What it is | How many |
|---|---|---|
| Hand | One low-poly right hand and forearm, 17 bones. The left one is the same model mirrored | 1 |
| Finger poses | Curl angles per joint: `grip`, `support`, `cradle`, `open` | 4 to about 7 |
| Weapon | Its own GLB with named empties (sockets) | 1 per weapon |

- **Rigid parts.** Every piece follows exactly one bone, so there is no weight painting. Changing a finger, a plate or a colour is a number in the script.
- **No textures.** Flat colours and neon strips. A skin is a colour swap.
- **No full arm IK.** The hand sits on the socket and the forearm points at a fixed elbow place off screen.

## Weapon contract

Metres, barrel along +Y in Blender (-Z in three.js), origin at the centre of the main handle.

| Empty | Required | Use |
|---|---|---|
| `socket_R`, `socket_L` | at least one | Where the hand goes. Custom property `pose` names the finger pose |
| `muzzle` | yes | Flash, tracer start |
| `sight` | yes | Aiming: the game moves this point to the screen centre, replacing the hand-tuned `adsPos` |
| `mag` | no | Planned: the magazine, for the reload. The game does not read it yet |

Moving parts are separate objects. The game moves `slide` on each shot; others (`pump`, `bolt`) need code. `app/city/weapons/hands.test.ts` checks every weapon in `WEAPONS` against this contract.

## Weapons and poses

| Weapon | Right | Left | Notes |
|---|---|---|---|
| Pistol, revolver | `grip` | `support` | |
| Dual pistols | `grip` | `grip` | The pistol model twice (`dual` in the config), no GLB of its own |
| SMG, rifle, machine gun, shotgun, sniper, grenade launcher | `grip` | `cradle` | |
| Missile launcher | `grip` | `grip` | Second handle under the tube |
| Melee, thrown | new pose | `open` or hidden | Not made |

## Left to do

- Balance the weapons and decide how the player gets them.
- Reload: the left hand goes to the magazine (`mag`). Today the whole weapon dips.
- Shotgun pump: `socket_L` would have to become a child of `pump` for the hand to follow it.

## Checked and not checked

- Checked in the browser at `max`: hip and aimed view of all ten, each one kills a 300-health soldier, explosions, scope. At `low` with touch (892 x 412): start, tap a slot, aim, change weapon. No console errors.
- Hand: 1,584 triangles. Weapons: 420 to 650. Everything together is about 0.6 MB; the first model was 8 MB.
- CPU time of one shot on the development PC at `max`: shotgun about 7 ms (nine rays), the others about 1 to 3 ms.
- Not checked: a real phone, the `medium` and `high` tiers, the mouse wheel (the test browser cannot lock the pointer).
