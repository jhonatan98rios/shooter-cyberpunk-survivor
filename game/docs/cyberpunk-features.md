# Cyberpunk features plan

How to make the game play like cyberpunk, and not only look like it. Written on 2026-12-25.

> **Status:** phase 1 is built (2026-12-25); the rest is only a plan. Each phase needs an explicit go before any code.

Units: metres, seconds. Numbers marked *(guess)* are starting points to tune by playing.

---

## 1. Scope

| Feature | Decision |
|---|---|
| Money earned in every run | **Yes** (phase 1) |
| Shop outside the run | **Yes** (phase 1). The car hack first, then the drone hack, the RAM upgrades and the hack upgrades |
| Car hack, RAM, aiming at the car | **Yes** (phase 2), one hack for cars; its versions come in phase 6 |
| Combat drones | **Yes** (phase 3) |
| Drone hack | **Yes** (phase 4), bought in the shop |
| RAM upgrades: more RAM, faster loading | **Yes** (phase 5), bought in the shop |
| Hack upgrades: stronger versions that cost more RAM | **Yes** (phase 6), bought in the shop |
| Active implants (slow motion, arm blades) | Not for now |
| Hacks on anything but cars and drones (helicopter, enemies, city) | Not for now |
| Enemy netrunner | Not for now |
| Humanity bar and cyberpsychosis | **No** |

The order matters: hacks can only be had from the shop, the shop needs money, and the drone hack needs drones.

```
play a run -> die -> money is banked -> shop -> buy a hack -> next run starts with it
```

---

## 2. Phase 1: money and shop

### Rules

- Every run gives money, however short, as soon as something was killed or a horde survived.
- Money is counted during the run and banked once, when the player dies.
- The balance and what was bought are kept between visits, in `localStorage`.
- An item is bought once and is owned for good. Every new run starts with it.
- The shop is outside the run: a **Shop** button on the home menu and one on the death screen. It is never open during a run.

### Numbers *(guess)*

| What | Value |
|---|---|
| Kill | $5 per XP the enemy gives: ganger $5, officer $10, riot $25, tactical $50, soldier $100, helicopter $300 |
| Horde survived | $50 |
| Car hack | $500, meant to take one or two runs |
| Drone hack | $800. On sale from phase 4, when there are drones |

Kills pay through XP, so a new enemy needs no price of its own.

### Tasks

1. **Earnings:** `config/economy.ts` (prices and pay) and `game/earnings.ts` (money from kills and hordes: pure), with tests.
2. **Profile:** `game/profile.ts`, a store for the balance and the owned items, in the style of `game/settings.ts`. A damaged or blocked storage must not break the game. Buying fails without enough money or when already owned. With tests.
3. **Payment:** count money in `game.ts`, bank it once at death. A restart or the end of a run cannot pay twice.
4. **HUD:** money of the run during play; earned and total on the death screen.
5. **Shop:** a panel (`hud/ShopMenu.tsx`), not a page, so that opening it from the death screen does not load the city again. It has the balance, a card per item (the list comes from `config/economy.ts`), price, and the states *buy*, *not enough money* and *owned*. Buttons on the home menu and the death screen. Has to work on touch.

Until phase 2 is built, the card of the car hack says that it does not work yet (`note` in `config/economy.ts`): take the note out then.

### Done when

- A run pays, the money is still there after a reload, and the hack can be bought exactly once.

---

## 3. Phase 2: car hack

### Rules

- Only for a player who bought it. Without it there is no loading bar, no prompt and no button.
- He looks at a car and presses **E** (free today). On touch, a **Hack** button. The hack loads first (see RAM below) and only then takes effect.
- What he looks at is found with a ray from the crosshair. Buildings block it; enemies do not, or a horde would make the hack useless.
- Once loaded, the car drives in **anticlockwise** circles, seen from above, for **3 s** or until it explodes, whichever comes first. Then it rolls to a stop, about 4 s more.
- It works on foot only, on any whole car: parked, or police. Not on wrecks, nor on a car that is already hacked.
- A press with no valid car, or without enough free RAM, does nothing.

### RAM: the time a hack takes to load

RAM is not a fuel that is spent and recovers. It is what a hack occupies while it loads, and it also sets the time: **a hack of 3 RAM occupies 3 RAM for 3 seconds**.

1. He presses the key on a target: the hack starts to load, and the target is locked in. The target goes on as if nothing happened.
2. Its RAM is taken until it is done. Another hack can load **at the same time** if it fits in the RAM that is left.
3. At the end the hack takes effect and its RAM is free at once, even while the first car still circles.

Nothing recovers, and there is no wait after a hack. One target can only have one hack loading.

| What | Value *(guess)* |
|---|---|
| RAM at the start | 3 |
| Car hack | 3 RAM, 3 s |
| Range | 40 m, only checked at the press |

What fits at the same time, with the basic hacks (the drone hack, 2 RAM, comes in phase 4):

| RAM | Loading in parallel |
|---|---|
| 3 | one car, or one drone |
| 4 | one car, or two drones |
| 5 | one car and one drone, or two drones |
| 6 | two cars, or one car and one drone, or three drones |

With the 3 RAM of the start, that means one hack at a time. More RAM and faster loading are bought in phase 5.

While it loads he is free to look away, move, shoot, change weapon and get into another car. A hack is cancelled, and its RAM freed, when the target is gone (exploded, taken away, or he gets into that car himself) or when he dies. A pause stops the clock. Player levels do not change it.

### How the car moves

`Car.drive` already takes pedals from any driver, so the hack is one more driver: full throttle up to a target speed, wheels to the left (`steer: -1`).

**The steering of today is not enough.** It gets weaker with speed. Simulated with the real `car.ts`, on open ground, from standing, for 3 s with a target of 12 m/s:

| Car | Steering of today | Wheels at full lock |
|---|---|---|
| Panamera | half a turn (194°), 19 x 11 m | **one turn (368°), 9 x 9 m** |
| Police car | half a turn (177°), 20 x 9 m | **about one turn (348°), 10 x 10 m** |
| Police pickup | under half (157°), 21 x 10 m | **most of a turn (312°), 10 x 10 m** |

So a hacked car needs the full steering angle at any speed. The player and the police keep the steering they have.

### What it does in a fight

- Running people over already works. At 12 m/s a hit takes about 72 health: it kills a ganger (40) and nearly an officer (75) before the endless-mode bonus.
- Hitting another car or a wall already damages the car and what it hits. Straight into a wall at 12 m/s costs 72 of 800, so **a healthy car rarely explodes in 3 s**; a damaged one can. If it should explode more often, that is a number to change on purpose, not a side effect.
- Kills made by a hacked car count for the player: XP and money.
- It can hit the player too, with the rules of today: a car only pushes him.

### Police cars

Today `patrols.ts` drives a police car while its crew is inside, and kills by such a car give the player nothing. From the moment the hack takes effect, not while it loads:

- the police driver is not asked at all, because he also turns the car directly during his swerve;
- the crew stays inside, and gets out after the hack; if the car explodes they die in it, which already gives the kill;
- its kills count for the player.

### Tasks

1. **RAM:** `config/hacks.ts` and `player/ram.ts` (a list of loading hacks, with the total RAM and the loading speed as parameters: pure). Tests: takes effect only at the end, refused without enough free RAM, two in parallel when they fit, RAM free again at once, only the hack of a lost target is cancelled.
2. **Circling:** full lock in `car.ts` and the hack driver in `cars/hack.ts` (pure). Tests: direction, 3 s, stops when broken, and normal steering unchanged.
3. **Aiming:** the car under the crosshair, from the hitboxes that `fleet.ts` already has. While he owns the hack it looks about 10 times per second for the prompt, and again at the press.
4. **Wiring:** key `E`, the hack in `game.ts`, the police rules above, and a clean state on a new run.
5. **HUD:** a prompt with the RAM cost when a car can be hacked, and the RAM as blocks, taken and free, with a loading bar for each hack. The prompt is dimmed without enough free RAM.
6. **Touch:** the Hack button, only when owned.
7. **Feedback:** a marker on the target while it loads, a synthesised sound for loading, done and cancelled, and sparks or a cyan glow on the hacked car, so that it is clear which one it is.
8. **Check in the game:** a parked car at a kerb, a car in a crowd, a police car on its way, a burning car, and the frame rate with the aiming ray on.

### Done when

- A bought hack loads for 3 s, then makes the car circle anticlockwise for 3 s and hurt what it hits. With 3 RAM nothing else can be hacked while it loads, and the next one can start right after. A player who did not buy it sees no trace of it.

---

## 4. Phase 3: combat drones

Like the helicopter, but small, weak and in numbers. In this phase they are only shot down; phase 4 adds the hack.

### Rules *(guess)*

| What | Value |
|---|---|
| First seen | 3 stars |
| Group | 2 or 3, at most 4 alive |
| Health | 60 |
| Height | 4 to 7 m, so that every weapon reaches it |
| Attack | short burst, 4 damage per hit, only with a clear line |
| XP | 5, so $25 |

- They hover around the player, keep apart from each other, and stay out of buildings.
- A light turns red before they shoot, as the helicopter's searchlight does.
- Shot down, one loses control, falls and explodes, with a small blast that hurts enemies and cars near it.
- They count towards the enemies allowed to shoot at once, so they do not simply add damage.

### Technical notes

- `air/pilot.ts` flies one helicopter over the roads. Drones get a pilot of their own, simpler. Tracers, explosions, puffs and hitboxes are reused.
- The model is made from scratch in Blender with a script, like the helicopter: light, rotors as separate nodes. No model from another game.
- All drones share their geometry and materials.

### Tasks

1. **Model:** `art/drone/build_drone.py` and `public/3D/drone.glb`.
2. **Flight:** `config/drones.ts` and `air/drone-pilot.ts` (hover, keep apart, attack, fall: pure), with tests.
3. **Scene:** `air/drones.ts`: model, hitboxes, light, gun, fall and blast.
4. **Spawning:** when they come and how many, in `game/director.ts`, with tests.
5. **Wiring:** XP, money, kills, cleaning up on a new run, and a buzz that fades with distance.
6. **Balance and speed:** play from 3 to 5 stars, and check the frame rate on the low quality tier.

### Done when

- Drones come from 3 stars, can be shot down with the pistol, and explode when they reach the ground.

---

## 5. Phase 4: drone hack

The second item of the shop. It reuses the RAM, the aiming ray, the key and the touch button of phase 2.

### Rules

- Bought on its own: it does not need the car hack, nor the other way round. Both share the RAM, and load in parallel when they fit. The prompt only shows for targets he can hack.
- Same **E** key: what is under the crosshair decides which hack runs.
- While the hack loads the drone keeps flying and shooting. Then it stops shooting, loses control, falls and explodes where it lands. This is the fall and the blast of phase 3, so it hurts enemies and cars near it.
- It counts as a kill of the player: XP and money, once. So do the enemies its blast kills.
- A drone that is already falling cannot be hacked. One shot down while the hack loads cancels it.

### Numbers *(guess)*

| What | Value |
|---|---|
| Cost | 2 RAM = 2 s, less than a car: a drone is weak |
| Range | 40 m at the press, as for cars |

Drones are small and move, so the aim is generous: the one closest to the crosshair within about 3 degrees, if no building is in the way. A drone wins over a car behind it.

### Tasks

1. **Shop item:** the drone hack in `config/economy.ts` and its cost in `config/hacks.ts`, with tests.
2. **Aiming:** drones as targets next to the cars, with the generous angle (the choice of target is pure), with tests.
3. **Effect:** the hack starts the fall in `air/drone-pilot.ts`, with tests: no more shots, one explosion, one reward.
4. **HUD and feedback:** the prompt with the cost for drones, a cyan flicker and a failing buzz as it falls.
5. **Check in the game:** with each hack alone, with both, with none, and on touch.

### Done when

- A bought drone hack brings down the drone he looks at, on top of a group if he times it well. A player who did not buy it can only shoot them.

---

## 6. Phase 5: RAM upgrades

Two upgrades in the shop, each with levels bought one after the other and kept for good. They matter only with a hack, so they are on sale once he owns one.

| Upgrade | What it does | Levels *(guess)* | Price per level *(guess)* |
|---|---|---|---|
| **More RAM** | more hacks at the same time; each takes as long as before | 4, 5, 6 RAM | $400, $800, $1600 |
| **Faster RAM** | every hack loads faster; it occupies the same RAM | x1.25, x1.5, x2 speed | $400, $800, $1600 |

Loading time = RAM of the hack / speed. At x2 the car hack loads in 1.5 s and still occupies 3 RAM.

More RAM also opens the stronger hacks of phase 6, which do not fit in 3. Until that phase is built, 4 and 5 RAM do nothing for a player with only the basic car hack. The card in the shop has to show what each level lets him do with the hacks he owns.

### Tasks

1. **Levels in the shop:** items with levels and a price for each in `config/economy.ts`; the profile keeps the level. Tests: levels in order, the last one ends the sale, a profile saved before this phase still loads.
2. **Effect:** a run starts with the RAM and the speed he owns, passed to `player/ram.ts`.
3. **Shop cards:** current level, next level, and what fits at the same time.
4. **HUD check:** 6 blocks and three loading bars, also on a phone.
5. **Balance:** whether hacking in parallel at full speed makes the guns pointless.

### Done when

- With 4 RAM two drones load side by side, with 6 two cars do, and each level of speed shortens the loading as the table says.

---

## 7. Phase 6: hack upgrades

A hack gets stronger versions. A stronger one needs more RAM, so it also takes longer to load.

| Car hack | Effect | RAM and loading time | Price *(guess)* |
|---|---|---|---|
| **Basic** (phase 2) | circles for 3 s | 3 | $500 |
| **Longer** | circles for 4 s, about one and a half turns | 4 | $600 |
| **Explosive** | circles for 3 s, then explodes | 5 | $1200 |

| Drone hack | Effect | RAM and loading time *(guess)* | Price *(guess)* |
|---|---|---|---|
| **v1: Crash** (phase 4) | loses control and falls where it is | 2 | $800 |
| **v2: Kamikaze** | throws itself at the nearest enemy and explodes | 3 | $1000 |
| **v3: Ally** | fights for the player for 3 s, shooting at enemies, then does what v2 does | 5 | $2000 |

### Rules

- Longer and Explosive are two different choices, not two steps: either can be bought once he owns the basic hack.
- The drone versions work the same way: v2 and v3 can each be bought once he owns v1.
- He owns every version he bought, and picks in the shop **which one he takes** into the run, one for cars and one for drones. In the run there is still one key.
- A version that needs more RAM than he has cannot be picked. The shop says how much is missing. So Longer needs one level of More RAM and Explosive needs two.
- Explosive uses the explosion that cars already have, with its damage to enemies, cars and the player. Its kills count for him. In a police car, the crew that is still inside dies with it.
- Kamikaze and Ally: enemies are people and other drones, not the helicopter. With no enemy in reach the drone falls, as in v1. While it is an ally it has another light colour, enemies do not shoot at it, and the player's bullets still bring it down. All its kills count for the player, and the drone itself pays once.
- A car that breaks before the end explodes at that moment, once, as in every version.

This is the trade: with 6 RAM he loads two basic hacks at once, or one explosive.

### Tasks

1. **Versions as data:** duration, RAM and *explodes at the end* for each version in `config/hacks.ts`, prices in `config/economy.ts`.
2. **Profile and shop:** versions owned and the one picked. Tests: cannot pick without the RAM, a profile saved before this phase has the basic one.
3. **Effect:** duration and final explosion in `cars/hack.ts`. Tests: 4 s, one explosion only, and no explosion in the other versions.
4. **Drone versions:** the dive at the nearest enemy, then the ally that shoots at enemies, in `air/drone-pilot.ts`. Tests: nearest target, no target, 3 s as an ally, one explosion, one reward.
5. **Warning:** the explosive car blinks faster and faster, so the player can get away.
6. **Balance:** each version is worth its RAM; compare one explosive with two basic hacks.

### Done when

- All versions of both hacks can be bought and picked, each does what the tables say, and none can be taken without the RAM for it.

---

## 8. Open questions

Until they are answered, the plan uses the value in the middle column.

| Question | Used in this plan | Other option |
|---|---|---|
| Are hacks bought for good? | Yes, once | Per run, or a number of uses |
| Can police cars be hacked? | Yes | Parked cars only |
| What about a run that is left before dying? | Pays nothing | Bank at every horde survived |
| Does he have to keep looking at the target while the hack loads? | No | Yes: looking away cancels it |
| Should cars with the basic or longer hack explode more often? | No, damage rules of today: that is what Explosive is for | Extra damage to the car during the hack |
| How are versions of a hack used? | One picked in the shop | All owned ones in the run, with a key to change |

---

## 9. Later, only if asked

- More shop items: running speed, skin armour, faster health recovery, highlighted enemies.
- More hacks: the helicopter's guns locked, a car sent straight ahead or in reverse.
- Active implants.

`AGENTS.md` and `README.md` say *no builds*. The two hacks do not break that. Upgrades and versions to choose from (phases 5 and 6) do, so the rule has to be reworded in both files then, and decided again before this list.
