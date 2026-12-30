# Modular first-person hands

Status: **ten weapons are in the game**, with a selector. Their numbers still need balancing.

Source of the models: `art/viewmodel/build_viewmodel.py` (list of weapons, finger poses, export), `build_hand.py` (the hand), `guns.py` (the weapons), `gun_kit.py` (the tools they are made with) and `baking.py` (textures), all in the same folder. How to add one, step by step: `.claude/skills/viewmodel-weapons/SKILL.md` (that folder is not in git).

## Why replace `fps_hands.glb`

One pistol and two arms, frozen in one pose: no skeleton, about 13,000 triangles, six textures, 8 MB. Another weapon would need new arms.

## The idea

Three independent things. A new weapon only adds the last one.

| Part | What it is | How many |
|---|---|---|
| Hand | One right hand in a tactical glove and a sleeve, 17 bones. The left one is the same model mirrored | 1 |
| Finger poses | Curl angles per joint: `grip`, `support`, `cradle`, `open` | 4 to about 7 |
| Weapon | Its own GLB with named empties (sockets) | 1 per weapon |

- **A real hand under the glove.** `build_hand.py` cuts it from `art/gangs/source/gangster_2255.glb` ("Gangster 2255" by 00amza, CC-BY-4.0, credit required), smooths the nails away and stands the glove off the skin. Joints and weights are computed from where a point lies in the open hand (`JOINTS`, `weights`): no weight painting. The bones of the source are not used, they sit too far forward.
- **Plates, strap and sleeve** are made in the script. Plates follow one bone; the strap borrows the weights of the glove under it, and the glove has no faces there, or it would come through when the wrist bends.
- **Hand textures are baked** by the same script (colour, normal, occlusion + roughness + metal, WebP) from procedural materials. The colour carries some of the occlusion, for the cheap materials of the low tiers.
- **Weapons are solid pieces**, all of our own design. Each is a function in `guns.py`: pieces with chamfers and cuts, each with a look (`metal`, `dark`, `polymer`, `rubber`, `steel`, `shell`, `glass`, `neon`), baked to one set of textures.
- **Texture sizes.** Colour and normal 1024 px, occlusion + roughness + metal 512 px. Pistol, revolver and SMG: all three at 512 px. WebP quality per map is in `baking.py` (`QUALITY`, `ORM_MAX`).
- **Enemies keep the older, plain weapons** (420 to 650 triangles). `art/soldiers/build_soldier.py` reads copies of them in `art/soldiers/guns/`.
- **Stocks stay low.** The camera cuts what is nearer than 0.1 m. When aiming, a stock higher than about 47 mm under the line of sight is cut open and shows its inside.
- **No full arm IK.** The hand sits on the socket and the forearm points at a fixed elbow place off screen.

## Weapon contract

Metres, barrel along +Y in Blender (-Z in three.js), origin at the centre of the main handle.

| Empty | Required | Use |
|---|---|---|
| `socket_R`, `socket_L` | at least one | Where the hand goes. Custom property `pose` names the finger pose |
| `muzzle` | yes | Flash, tracer start |
| `sight` | yes | Aiming: the game moves this point to the screen centre, replacing the hand-tuned `adsPos` |
| `mag` | no | Planned: the magazine, for the reload. The game does not read it yet |

Moving parts are separate objects. In `guns.py` they are the pieces added while `k.part` is set. The game moves `slide` on each shot (pistol). The shotgun has `pump`, with `socket_L` as its child (`L_on` in `ARSENAL`) so the hand goes with it, and `shell`, the empty one that flies out; `pump.ts` has the timing and `pump` in `config/weapons.ts` the numbers. Others (a bolt) need code. `app/city/weapons/hands.test.ts` checks every weapon in `WEAPONS` against this contract.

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

## Checked and not checked

- Checked in the browser at `max`: hip and aimed view of all ten, each one kills a 300-health soldier, explosions, scope. At `low` with touch (892 x 412): start, tap a slot, aim, change weapon. No console errors.
- Hand: 6,910 triangles each, 0.61 MB. Weapons: 1,600 triangles (pistol) to 5,000 (machine gun, sniper), 0.16 to 0.49 MB. The whole folder: 3.8 MB.
- Texture memory, computed: hand and each big weapon about 13 MB at `high` and `max` (three maps), 6 MB at `low` and `medium` (colour only); pistol, revolver and SMG 4 MB and 1.4 MB. Only weapons that were shown are in memory.
- After the detailed weapons came in: seen at `max` (all ten, at the hip; aimed, all but the sniper) and at `medium`, 1170 x 540 (SMG, shotgun, missile launcher).
- CPU time of one shot on the development PC at `max`: shotgun about 7 ms (nine rays), the others about 1 to 3 ms.
- Shotgun pump, stepped frame by frame at `max` and at `medium` (1170 x 540): hip, aimed, changing weapon and reloading half way.
- Not checked: how the pump sounds, the frame rate with the new weapons, the `high` tier, the mouse wheel (the test browser cannot lock the pointer).
