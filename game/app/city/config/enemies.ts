// Enemy numbers. Units: metres, seconds, radians. The shape is `EnemyType` (enemies/types.ts).
// OFFICER has every number spelled out; the other classes start from it and change what makes them different
// (see docs/bestiary.md). The officer has a model of his own; the others come from art/soldiers/build_soldier.py.
// Health, damage, fire rate, speed and XP grow from tier to tier by about the same factor each time: health x1.8,
// damage x1.4, fire rate x1.25, speed x1.3, XP x2. A test holds them to it.
import { DESERT_STARS, SUBURB_STARS, type Star } from "./threat";
import type { EnemyType, Vec3 } from "../enemies/types";
import { PLAYER } from "./player";

// The plain police of the first star: weak, comes in numbers.
export const OFFICER: EnemyType = {
  name: "officer",
  model: "/3D/enemies/officer.glb",
  look: { tint: [1, 1, 1], glow: [0, 0, 0] },
  height: 1.9, // m, helmet included: the GLB is far bigger and is scaled to this. He stands straight; the others stoop, so their heights are larger
  radius: 0.42, // m, collision circle
  muzzle: [0.19, 1.425, 0.635], // where the P90 muzzle is, model space (+Z is front)
  fade: 0.25, // s, animation cross-fade
  walkClipSpeed: 1.7, // m/s the walk clips were made for: faster units play them faster
  clips: { idle: "Idle", walk: "Walk", fireIdle: "Fire Idle", fireWalk: "Fire Walk" },

  // Look of the materials (the GLB's own specular-glossiness data is not read, see load-skinned.ts).
  material: { gunName: "p90", gunMetalness: 0.4, gunRoughness: 0.5, bodyMetalness: 0, bodyRoughness: 0.8 }, // gunName: material whose name contains it

  xp: 1,
  health: 40,
  headMul: 2, // damage multiplier for a head hit
  hitbox: {
    body: { size: [0.635, 1.53, 0.475], y: 0.765 }, // box, m
    head: { radius: 0.18, y: 1.73 }, // sphere, m
  },
  deathFall: 0.6, // s to fall backwards (the GLB has no death clip)
  limp: {
    Bone_001_09: 0.2, Bone_010_010: 0.5, // chest, head
    Bone_013_013: 0.7, Bone_014_014: 0.7, Bone_025_025: 0.7, Bone_026_026: 0.7, // upper arms, forearms
    Bone_007_037: 0.35, Bone_008_038: 0.5, Bone_004_041: 0.35, Bone_005_042: 0.5, // thighs, calves
  },
  lying: 0.25, // m, from the middle of the body to the back (pouches included)
  corpseTime: 3, // s the body stays on the ground
  knockdown: { fall: 0.22, time: 3, rise: 0.7 }, // run over by a car or thrown by a blast: s to fall, dead or not; if alive, s until he starts to get up, s to get up

  // Movement
  walkSpeed: 2.6, // m/s
  leap: 0, // m: from the third star on they have the super jump of the player
  turnRate: 6, // rad/s
  stopDist: 6, // m: he stops walking and just shoots
  separation: 0.9, // m: officers push each other apart below this distance
  waypointRadius: 3, // m: a junction waypoint counts as reached inside this distance
  repathInterval: 0.5, // s between route recalculations while there is no line of sight
  stuckTime: 2, // s: less than stuckProgress of progress in this time counts as stuck (repath, then respawn)
  stuckProgress: 0.5, // m that must be covered per stuckTime
  flank: { spread: 5 }, // m: each slot walks at a point 2.5-5 m to one side of the player (alternating sides) while it has a clear line
  strafe: { speed: 1, time: [0.6, 1.6], pause: [0.8, 2.5] }, // side steps while shooting: m/s, s per step, s standing between steps

  // Shooting
  fireRange: 20, // m
  shotInterval: 1, // s between shots
  shotJitter: [0.8, 1.25], // multiplier on shotInterval, random between
  firstShot: [0.6, 1.6], // s until the first shot after spawning, random between
  blockedRetry: 0.4, // s before looking again when a wall is in the way
  aimPose: 1.2, // s he keeps the shooting pose after a clear shot
  hitReaction: 0.5, // s: a hit makes him shoot back within this time
  damage: 4, // per hit on the player
  hitChance: { base: 0.8, perMetre: 0.017, min: 0.15, max: 0.8 }, // base - perMetre * distance, clamped
  miss: { along: [2, 12], side: 1.2, height: 0.5 }, // where a missed bullet ends, relative to the player

  leash: 60, // m: farther than this from the player, and not getting closer for lostTime, he counts as left behind and comes back near him
  lostTime: 5, // s

  // Spawning: on the road the player is on (else a neighbouring road), out of his sight and at least `dist` away by road
  spawn: {
    dist: 45, // m, walking distance along the roads (nav.ts pathLength)
    slotSpacing: 12, // m between lanes
    lanes: 4, // squad members share this many distances, or a big group would stretch across the map
    jitter: 10, // m, random extra
    zSpread: 8, // m either side of the road axis
    endMargin: 10, // m kept from the ends of a road
    hideAngle: Math.PI / 3, // rad (60 deg): a point farther than this from where he looks is out of view. Half the horizontal FOV is ~51 deg (70 deg vertical, 16:9), plus a margin
    farView: 110, // m: past this he may appear in plain view, too small to notice. Only used to get ahead of a moving player
    lead: { evasion: 0.4, chance: 0.6 }, // a player moving at this share of running speed or more finds this share of them ahead: walking away is not a way out
    tries: 8, // candidates tried on the player's own road (alternating ahead and behind)
    scanStep: 30, // m: every pair of those is this much farther along the road, so the whole road gets scanned
    roadSamples: 3, // candidates per other road when the player's own road has none out of sight (so at most 8 + 5 * 3 = 23 checks)
    maxPath: 300, // m, walking distance: farther than this is minutes of walking
    maxDist: 200, // m, straight distance
  },

  tracer: { width: 0.02, color: [0.8, 2, 3], speed: 260, length: 6 },
  flash: { color: [1.2, 2, 3], time: 0.06, size: [0.25, 0.45], forward: 0.35 }, // forward: m ahead of the muzzle
};

// The officer at another height: the hitboxes and the collision circle grow with him.
function sized(height: number): Pick<EnemyType, "height" | "radius" | "hitbox"> {
  const k = height / OFFICER.height;
  const { body, head } = OFFICER.hitbox;
  const [x, y, z] = body.size;
  const stoop = head.y * 0.045; // the hitboxes end between where his head is when he stands and when he walks
  return {
    height,
    radius: OFFICER.radius * k,
    hitbox: { body: { size: [x * k, (y - stoop) * k, z * k], y: (body.y - stoop / 2) * k }, head: { radius: head.radius * k, y: (head.y - stoop) * k } },
  };
}

// What the GLBs of art/soldiers/build_soldier.py share. The script prints `muzzle`, for a height of 1 m.
function soldier(name: string, height: number, muzzle: Vec3): Pick<EnemyType, "name" | "model" | "height" | "radius" | "muzzle" | "hitbox" | "clips" | "walkClipSpeed" | "material" | "limp"> {
  return {
    ...sized(height),
    name,
    model: `/3D/enemies/${name}.glb`,
    muzzle: [muzzle[0] * height, muzzle[1] * height, muzzle[2] * height],
    clips: { idle: "Fire Idle", walk: "Walk", fireIdle: "Fire Idle", fireWalk: "Fire Walk" },
    walkClipSpeed: 2.6,
    material: { ...OFFICER.material, gunName: "VM_gun" },
    limp: {
      Pelvis: 0, Spine: 0.2, Chest: 0.2, Neck: 0.2, Head: 0.5,
      LeftShoulder: 0, LeftArm: 0.8, LeftForeArm: 0.8, LeftHand: 0.5, RightShoulder: 0, RightArm: 0.8, RightForeArm: 0.8, RightHand: 0.5,
      LeftUpLeg: 0.4, LeftLeg: 0.5, LeftFoot: 0.3, RightUpLeg: 0.4, RightLeg: 0.5, RightFoot: 0.3,
    },
  };
}

// The armoured police: medium range.
export const TROOPER: EnemyType = {
  ...OFFICER,
  ...soldier("trooper", 2.02, [-0.075, 0.784, 0.201]),
  look: { tint: [2.2, 2.2, 2.2], glow: [0.002, 0.002, 0.003] },
  xp: 2,
  health: 75,
  walkSpeed: 3.3,
  stopDist: 12,
  fireRange: 40,
  shotInterval: 0.8,
  damage: 6,
};

// Fights at close range.
export const RIOT: EnemyType = {
  ...OFFICER,
  ...soldier("riot", 2.22, [-0.075, 0.795, 0.319]),
  look: { tint: [2, 2.2, 2.6], glow: [0, 0.003, 0.009] },
  xp: 5,
  health: 135,
  walkSpeed: 4.2,
  leap: PLAYER.jump.height,
  stopDist: 5,
  fireRange: 18,
  shotInterval: 0.65,
  damage: 8,
};

// Faster than a walking player, long range.
export const TACTICAL: EnemyType = {
  ...OFFICER,
  ...soldier("tactical", 2.02, [-0.075, 0.784, 0.327]),
  look: { tint: [1.4, 1.3, 1.5], glow: [0.004, 0.002, 0.005] },
  xp: 10,
  health: 245,
  walkSpeed: 5.4,
  leap: PLAYER.jump.height,
  stopDist: 16,
  fireRange: 40,
  shotInterval: 0.5,
  damage: 10,
  tracer: { ...OFFICER.tracer, color: [2.4, 0.8, 3] },
  flash: { ...OFFICER.flash, color: [2.4, 1, 3] },
};

// Very fast and strong: only a running player gets away from him.
export const SOLDIER: EnemyType = {
  ...OFFICER,
  ...soldier("soldier", 2.15, [-0.075, 0.793, 0.408]),
  look: { tint: [2, 1.6, 1.6], glow: [0.008, 0.001, 0.001] },
  xp: 20,
  health: 450,
  walkSpeed: 7,
  leap: PLAYER.jump.height,
  turnRate: 9,
  stopDist: 8,
  fireRange: 40,
  shotInterval: 0.4,
  damage: 14,
  tracer: { ...OFFICER.tracer, color: [3.2, 0.5, 0.4] },
  flash: { ...OFFICER.flash, color: [3.2, 0.9, 0.7] },
};

// ---- the gangs of the suburb ----
// Models: art/gangs/build_gangs.py, which prints `tall` and `muzzle`. No tier of their own: tiers 1 and 2 have several.
// tall: m, whatever sticks out of the head included, because the GLB is scaled to it; the hitboxes follow the man.
// wide: his trunk against the officer's.
// They stoop: walking and shooting they are 10% shorter than `height`, the armoured police 7%. So the heights are large:
// even then the head of the smallest is level with the player's eyes.
function gangster(name: string, height: number, muzzle: Vec3, { tall = height, wide = 1 } = {}) {
  const { radius, hitbox } = sized(height);
  const [x, y, z] = hitbox.body.size;
  const size: Vec3 = [x * wide, y, z * wide];
  return {
    ...OFFICER,
    ...soldier(name, tall, muzzle),
    radius,
    hitbox: { ...hitbox, body: { ...hitbox.body, size } },
    look: { tint: [1.5, 1.5, 1.5], glow: [0.002, 0.002, 0.002] },
    tracer: { ...OFFICER.tracer, color: [3, 1.6, 0.6] },
    flash: { ...OFFICER.flash, color: [3, 1.8, 0.8] },
  } satisfies EnemyType;
}

// Tier 1. Lean and quick, falls easily.
export const RUNNER: EnemyType = { ...gangster("runner", 2.02, [-0.067, 0.816, 0.266]), health: 32, walkSpeed: 3.2, stopDist: 5 };

// Tier 1. Slower, with more clothes on.
export const SCAV: EnemyType = { ...gangster("scav", 2.06, [-0.068, 0.825, 0.269]), health: 45, walkSpeed: 2.5 };

// Tier 2. Medium range, in a dead policeman's mask.
export const LOOTER: EnemyType = {
  ...gangster("looter", 2.12, [-0.067, 0.818, 0.4]),
  xp: 2,
  health: 75,
  walkSpeed: 3.3,
  stopDist: 12,
  fireRange: 40,
  shotInterval: 0.8,
  damage: 6,
};

// Tier 2. Comes close with his shotgun.
export const SPIKE: EnemyType = {
  ...gangster("spike", 2.18, [-0.065, 0.791, 0.374], { tall: 2.25 }),
  xp: 2,
  health: 80,
  walkSpeed: 3.8,
  stopDist: 5,
  shotInterval: 0.95,
  damage: 7,
};

// Tier 2. Big target, slow, takes a lot.
export const BRUTE: EnemyType = {
  ...gangster("brute", 2.3, [-0.067, 0.818, 0.481], { wide: 1.2 }),
  xp: 3,
  health: 120,
  walkSpeed: 2.3,
  stopDist: 9,
  fireRange: 30,
  shotInterval: 0.6,
  damage: 5,
};

// A target at full running speed is hit this much less often.
export const EVASION_MAX = 0.5;

// Taking turns at shooting (enemies/fire-turns.ts), seconds. How many at once depends on the stars (threat.ts).
export const FIRE_TURNS = {
  hold: [2, 3.5], // how long a turn lasts, random between
  rest: 5, // after a turn the others go first for this long (much less and the nearest few keep every turn)
  windup: [0.25, 0.7], // aiming before the first shot of a turn
} as const;

// The police by tier, weakest first.
export const ENEMIES = [OFFICER, TROOPER, RIOT, TACTICAL, SOLDIER] as const;

// Who comes on a map (CityMap.foes). tiers: the types of each tier, each as likely as the others.
// crewFrom: the weakest tier (index) that comes in a police car; police only, from there on.
// helicopter: false where it never comes. A tier may have machines too (config/machines.ts), or nobody.
// places: how many of each tier may be alive, one row per star; without, as game/places.ts shares them out.
// boss: the big one comes at the last star, and only its end wins the map.
// stars, base: how much harder the map is than the first one: how many come (threat.ts), and what everybody but the boss has on
// top of his class. boost: what they have on top of that for each star. ENDLESS (threat.ts) comes on top.
// pay: how many times the money of a kill (config/economy.ts), whole so that money stays whole. XP does not change.
// Each map pays more per minute at its first star than the one before at its third (ladder.test.ts).
export type MachineKind = "robot" | "urubu";
export type Foes = { tiers: readonly (readonly (EnemyType | MachineKind)[])[]; crewFrom: number; places?: readonly (readonly number[])[]; helicopter?: boolean; boss?: boolean; stars?: readonly Star[]; base?: More; boost?: readonly More[]; pay?: number };
type More = { health: number; damage: number };
export const isMachine = (one: EnemyType | MachineKind): one is MachineKind => typeof one === "string";
export const peopleOf = (foes: Foes): EnemyType[] => foes.tiers.flat().filter((one): one is EnemyType => !isMachine(one));

export const POLICE: Foes = { tiers: ENEMIES.map((type) => [type]), crewFrom: 1 };

// The police stay out of the suburb until the third star; then they come on top of the gangs.
export const GANGS_AND_POLICE: Foes = { tiers: [[RUNNER, SCAV], [LOOTER, SPIKE, BRUTE], [RIOT], [TACTICAL], [SOLDIER]], crewFrom: 2, stars: SUBURB_STARS, base: { health: 1.7, damage: 1.7 }, pay: 2 };

// The desert (docs/desert.md): the Urubus, robots, the combat drones (they have no places: config/drones.ts), hordes of gangsters,
// the boss alone. No police at all. The last level: they are tougher than elsewhere, and more so with every star.
const DESERT_PLACES = [
  [10, 0, 0, 0, 0],
  [8, 5, 0, 0, 0],
  [7, 6, 0, 0, 0],
  [5, 4, 0, 12, 0],
  [5, 5, 0, 15, 0],
];
export const DESERT_FOES: Foes = { tiers: [["urubu"], ["robot"], [], [RUNNER, SCAV, LOOTER, SPIKE, BRUTE], []], places: DESERT_PLACES, crewFrom: 5, helicopter: false, boss: true, stars: DESERT_STARS, base: { health: 2.4, damage: 2.1 }, pay: 4, boost: [
  { health: 1.2, damage: 1.25 },
  { health: 1.4, damage: 1.5 },
  { health: 1.6, damage: 1.7 },
  { health: 1.8, damage: 1.85 },
  { health: 2, damage: 2 },
] };
