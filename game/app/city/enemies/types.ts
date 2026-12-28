// What an enemy type is, as data. A new unit (SWAT, soldier, drone) is a new entry in
// config/enemies.ts; only a different behaviour needs new code (brain.ts).
// Units: metres, seconds, radians.

export type Vec3 = readonly [number, number, number];
export type Range = readonly [number, number];

export type ClipKey = "idle" | "walk" | "fireIdle" | "fireWalk";

export type EnemyType = {
  name: string;

  // Model (skinned GLB)
  model: string; // types that share a GLB load it once
  look: { tint: Vec3; glow: Vec3 }; // tint multiplies the model's colours; glow is light of its own added on top (PBR materials only)
  height: number; // m: the GLB is scaled to this
  radius: number; // m, collision circle
  muzzle: Vec3; // where the gun muzzle is, model space (+Z is front)
  fade: number; // s, animation cross-fade
  walkClipSpeed: number; // m/s at which the walk clips look right
  clips: Record<ClipKey, string>; // animation clip name for each state
  material: { gunName: string; gunMetalness: number; gunRoughness: number; bodyMetalness: number; bodyRoughness: number };

  xp: number; // what killing one is worth

  // Health and hitboxes
  health: number;
  headMul: number; // damage multiplier for a head hit
  hitbox: { body: { size: Vec3; y: number }; head: { radius: number; y: number } };
  deathFall: number; // s to fall backwards (no death clip)
  limp: Readonly<Record<string, number>>; // the bones that go loose when he falls, like a rag doll: bone name -> how far each may swing, rad
  lying: number; // m: how much he is raised when he lies, half his thickness, or he would sink into the ground
  corpseTime: number; // s the body stays on the ground
  knockdown: { fall: number; time: number; rise: number }; // s to fall when something throws him over (dead or not), s from then until he starts to get up (the fall included), s to get up

  // Movement
  walkSpeed: number; // m/s
  leap: number; // m he can jump up, to get at somebody on a roof (roofs.ts); 0: he stays on the street
  turnRate: number; // rad/s
  stopDist: number; // m: stops walking and just shoots
  separation: number; // m: they push each other apart below this distance
  waypointRadius: number; // m: a junction waypoint counts as reached inside this distance
  repathInterval: number; // s between route recalculations while there is no line of sight
  stuckTime: number; // s: less than stuckProgress of progress in this time counts as stuck (repath, then respawn)
  stuckProgress: number; // m that must be covered per stuckTime
  flank: { spread: number }; // m: sideways offset of the goal while he walks in the open; each slot gets its own, alternating sides, between spread/2 and spread
  strafe: { speed: number; time: Range; pause: Range }; // side steps while he stands and shoots: speed in m/s, how long a step lasts and how long he stands between steps (s)

  // Shooting
  fireRange: number; // m
  shotInterval: number; // s between shots
  shotJitter: Range; // multiplier on shotInterval
  firstShot: Range; // s until the first shot after spawning
  blockedRetry: number; // s before looking again when a wall is in the way
  aimPose: number; // s the shooting pose is kept after a clear shot
  hitReaction: number; // s: a hit makes him shoot back within this time
  damage: number; // per hit on the target
  hitChance: { base: number; perMetre: number; min: number; max: number }; // base - perMetre * distance, clamped
  miss: { along: Range; side: number; height: number }; // where a missed bullet ends, relative to the target

  leash: number; // m: an enemy farther than this from the target, and not closing in for lostTime, is left behind, and is moved closer
  lostTime: number; // s

  // Spawning: on the road the target is on, out of his sight (see enemies/spawn.ts)
  spawn: { dist: number; slotSpacing: number; lanes: number; jitter: number; zSpread: number; endMargin: number; hideAngle: number; farView: number; lead: { evasion: number; chance: number }; tries: number; scanStep: number; roadSamples: number; maxDist: number; maxPath: number };

  tracer: { width: number; color: Vec3; speed: number; length: number };
  flash: { color: Vec3; time: number; size: Range; forward: number }; // forward: m ahead of the muzzle
};
