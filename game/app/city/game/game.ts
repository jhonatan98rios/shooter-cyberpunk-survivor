import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { shapeOf } from "../maps/lot";
import type { MapName } from "../maps/names";
import { setGround } from "../core/ground";
import type { CityMap } from "../maps/types";
import { buildEnvironment, createLightPools } from "../world/neon";
import { createInput, type Input, type MoveIntent } from "../player/input";
import type { Stick } from "../player/stick";
import { createTouchInput, type TouchInput } from "../player/touch";
import { createDash } from "../player/dash";
import { playDash } from "../player/dash-sound";
import { createHook } from "../player/hook";
import { createJumpFx } from "../player/jump-fx";
import { createOptics } from "../player/optics";
import { NOT_CARRIED, surf } from "../player/surf";
import { createMovement } from "../player/movement";
import { Player } from "../player/player";
import { createStance } from "../player/stance";
import { statsAt, weaponAt, type PlayerStats } from "../player/stats";
import { createBuildings } from "../buildings/buildings";
import type { Car } from "../cars/car";
import { fallDamage } from "../cars/bike";
import { crashDamage, driverDamage } from "../cars/crash";
import { createDriving } from "../cars/driving";
import { createFleet } from "../cars/fleet";
import { playBlast } from "../weapons/sounds";
import { createWeapon } from "../weapons/weapon";
import { createSquad } from "../enemies/squad";
import type { EnemyType } from "../enemies/types";
import { BUILDINGS } from "../config/buildings";
import { BIKE, LOOSE_BIKES } from "../config/bikes";
import { CARS } from "../config/cars";
import { ENEMIES, isMachine, peopleOf } from "../config/enemies";
import { PATROL } from "../config/patrols";
import { EXPLOSION_DEATH_DELAY, EXPLOSIONS } from "../config/explosions";
import { qualityWithout, type EffectName, type QualityName, type ResolutionName } from "../config/quality";
import { DASH_FX, EYES_FX, HUD, PLAYER, TOUCH, JUMP_FX } from "../config/player";
import { UPGRADES } from "../config/progression";
import { RENDER } from "../config/render";
import { WEAPON_ORDER, WEAPONS, type WeaponId } from "../config/weapons";
import { MUSIC } from "../config/music";
import { closeAudio, loopFile } from "../core/audio";
import { rectFromCentre, roofUnder, type Rect } from "../core/collision";
import { createHitWorld } from "../core/hits";
import { createCover, type Cover } from "../cover/probe";
import { enterFullscreen, enterLandscape, followRotation, isPortrait, onPortrait } from "../core/landscape";
import { simplifyMaterials } from "../core/simple-materials";
import { disposeObject } from "../core/three-utils";
import { addLighting } from "../world/lighting";
import { createLots } from "../world/lots";
import { createRenderer, type RenderStats } from "../world/renderer";
import { createHaze } from "../world/haze";
import { createLightning } from "../world/lightning";
import { createPuddles } from "../world/puddles";
import { createRain } from "../world/rain";
import { createStorm } from "../world/storm";
import { createWindSound, createRainSound, playThunder } from "../world/weather-sounds";
import { HELICOPTER } from "../config/helicopter";
import { DRONES } from "../config/drones";
import { DUST } from "../config/dust";
import { createDrones } from "../air/drones";
import { createHelicopter } from "../air/helicopter";
import { createDust } from "../fx/dust";
import { createHacks } from "../hacks/hacks";
import { createMachines } from "../machines/machines";
import { installDebug, removeDebug } from "./debug";
import { chances, draw, requeue } from "./draw";
import { createDirector } from "./director";
import { createPatrols } from "./patrols";
import { createEarnings } from "./earnings";
import { profile, valueAt } from "./profile";
import { createProgression } from "./progression";
import { createPerf, type PerfSample } from "./perf";
import { DRACO_PATH } from "./preload";
import { offer, type Upgrade } from "./upgrades";
import type { HudStore, Mode } from "./hud-store";

// The whole game for the /city route: scene, player, weapon, enemies, input and the frame loop.
// React only mounts it (CityAvenue.tsx) and draws the HUD from the store.

// Sent to the HUD every first-person frame. hurt and hit are 0..1 and fade out; stick is the touch move
// stick to draw (null with mouse and keyboard).
export type Feedback = { hurt: number; hit: number; hitKill: boolean; stick: Readonly<Stick> | null };

export type Game = {
  touch: TouchInput | null; // the on-screen controls call it; null with mouse and keyboard
  landscape: () => void; // fullscreen + landscape lock, from a user gesture (the rotate screen)
  setView: (v: string) => void; // orbit camera preset of the map (leaves first person)
  setMode: (m: Mode) => void;
  restart: () => void;
  takeUpgrade: (u: Upgrade, slot?: number) => void; // a card of the level-up menu. slot: the weapon to drop when he has no free one
  flee: () => void; // after winning: the run is over and paid. The caller leaves the page
  fight: () => void; // after winning: the run goes on
  selectWeapon: (id: WeaponId) => void;
  setResolution: (r: ResolutionName) => void;
  setCovered: (on: boolean) => void; // a cutscene hides the game: it draws nothing, so the video has the machine for itself
  stats: () => PerfSample & RenderStats; // averages since the last call
  dispose: () => void;
};

// The map and the quality tier are fixed for the life of the game (lights and materials decide the shaders): to change
// one, dispose the game and create a new one.
export type GameOptions = { map: CityMap; name: MapName; quality: QualityName; resolution: ResolutionName; off?: EffectName[] };

export function createGame(container: HTMLElement, hud: HudStore, options: GameOptions, onFeedback: (f: Feedback) => void): Game {
  hud.reset();
  const { map, name } = options;
  setGround(map.ground ?? null); // first: everything below stands on it
  let disposed = false;
  let raf = 0;
  const state = { mode: "orbit" as Mode };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(RENDER.camera.fovOrbit, 1, RENDER.camera.near, RENDER.camera.far);
  const quality = qualityWithout(options.quality, options.off ?? []);
  const sky = quality.post === "inline" ? (map.sky?.inline ?? RENDER.skyInline) : (map.sky?.color ?? RENDER.sky);
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.FogExp2(sky, RENDER.fogDensity);
  const gfx = createRenderer(container, scene, camera, quality, options.resolution);
  const perf = createPerf();
  const dom = gfx.renderer.domElement;

  const controls = new OrbitControls(camera, dom);
  controls.maxPolarAngle = Math.PI * 0.499;
  controls.minDistance = 3;
  const moveCamera = (name: string) => {
    const v = map.views[name];
    camera.position.set(...v.pos);
    controls.target.set(...v.target);
    (scene.fog as THREE.FogExp2).density = v.fog;
    controls.update();
  };
  moveCamera("aerial");

  // First person: collision rectangles are filled once the buildings are placed.
  const lotRects = map.openLots ? map.lots.map(shapeOf) : undefined; // else the footprints, once they are placed
  const rects: Rect[] = [
    ...map.fences.map((f) => rectFromCentre(f.x, f.z, f.sx, f.sz)),
    ...(lotRects ?? []).flat(),
    ...(map.props ?? []).flatMap(shapeOf),
  ];
  const hits = createHitWorld(); // bullets hit the buildings (added as they are placed), the street and the ground

  const feedback: Feedback = { hurt: 0, hit: 0, hitKill: false, stick: null };
  const touchMode = wantsTouch();
  const menuOpen = () => !!hud.get().upgrade || !!hud.get().win; // the world waits for his choice
  const inputEvents = {
    onEngageChange: (engaged: boolean) => hud.set({ engaged }),
    onTrigger: (down: boolean) => weapon.trigger(down),
    onAim: (on: boolean) => {
      weapon.aim(on);
      stance.aim(on);
      optics.aim(on);
    },
    onAimTwice: () => player.alive && !driving.car() && !menuOpen() && optics.press(),
    onReload: () => weapon.reload(),
    onCrouch: () => {
      if (player.alive && !driving.car()) stance.toggle();
    },
    onInteract: () => {
      if (!player.alive) return;
      if (driving.car()) driving.leave();
      else driving.enter();
    },
    onJump: () => {
      if (!hud.get().canJump || !player.alive || driving.car() || menuOpen() || hook.press() || !movement.jump()) return;
      if (stance.crouched()) stance.toggle();
      jumpFx.takeOff(feet());
    },
    onDash: () => {
      if (hud.get().dash === null || !player.alive || driving.car() || menuOpen() || !dash.start(camera.rotation.y)) return;
      hook.stop();
      if (stance.crouched()) stance.toggle();
      player.invulnerable = true;
      playDash();
    },
    onHack: () => {
      if (!menuOpen()) hacks.press();
    },
    onSlot: (i: number) => {
      const id = weapon.ammo().owned[i];
      if (id && !menuOpen()) weapon.select(id);
    },
    onCycle: (step: 1 | -1) => weapon.cycle(step),
  };
  const touch = touchMode ? createTouchInput(camera, dom, {
        ...inputEvents,
        onStartTap: () => void enterFullscreen(), // when turning the phone did not do it
        onToggles: (toggles) => hud.set({ toggles }),
        onPedals: (pedals) => hud.set({ pedals }),
      }) : null;
  const input: Input = touch ?? createInput(camera, dom, inputEvents);
  hud.set({ touch: !!touch, portrait: !!touch && isPortrait() });
  // touch play is landscape only: turning the phone upright pauses and asks to turn it back
  const stopPortrait = touch
    ? onPortrait((portrait) => {
        hud.set({ portrait });
        if (portrait) touch.release();
      })
    : null;
  const stopRotation = touch ? followRotation() : null;
  feedback.stick = touch?.stick ?? null;
  const player = new Player(camera, {
    onDamage: (hp) => {
      hud.set({ hp });
      feedback.hurt = 1;
    },
    onHeal: (hp) => {
      if (Math.ceil(hp) !== Math.ceil(hud.get().hp)) hud.set({ hp }); // the bar shows whole points
    },
    onDeath: () => {
      weapon.aim(false);
      optics.aim(false);
      if (blownUp) deathT = EXPLOSION_DEATH_DELAY;
      else showDeath();
    },
  });
  // He has survived long enough: the badge is his whatever comes next, and the world waits for his choice.
  let won = false; // in this run
  const win = () => {
    won = true;
    showMoney();
    hud.set({ win: { first: profile.win(name) }, threat: director.threat() });
    input.release();
  };
  const flee = () => {
    if (hud.get().win) payOut();
  };
  const fight = () => {
    if (!hud.get().win) return;
    hud.set({ win: null });
    input.engage(); // this runs inside the click on the button
    if (touchMode) void enterFullscreen();
  };
  let blownUp = false; // what is hurting him right now is an explosion
  const blowUp = (hurt: () => void) => {
    blownUp = true;
    hurt();
    blownUp = false;
  };
  let deathT = 0; // s left until the death screen
  const showDeath = () => {
    deathT = 0;
    showMoney();
    payOut();
    hud.set({ dead: true, threat: director.threat() });
    input.release(); // the world stops
  };
  // What the cars stop. The one he drives does not count: it is what enemies shoot at.
  const cover: Cover = (from, to) => inTheWay(from, to);
  const stance = createStance(cover, (crouched) => hud.set({ crouched }));
  const movement = createMovement(camera, rects, () => player.stats.moveScale * (stance.crouched() ? PLAYER.crouch.speed : 1), (p, r, reach) => [fleet.pushOut(p, r, 0, reach), machines.pushOut(p, r, reach)].includes(true), stance.eyeHeight, (p, reach) => Math.max(fleet.floor(p, reach), machines.floor(p, reach)));
  const jumpFx = createJumpFx(scene);
  const dash = createDash();
  const showDash = () => {
    if (gfx.setBlur) gfx.setBlur(dash.rush() * DASH_FX.blur);
    else weapon.widen(dash.rush() * DASH_FX.fov);
    const charge = Math.floor(dash.charge() * 20) / 20; // not a new picture of the HUD every frame
    if (hud.get().dash !== null && hud.get().dash !== charge) hud.set({ dash: charge });
  };
  const footing = new THREE.Vector3();
  const feet = () => footing.set(camera.position.x, movement.feet() + 0.05, camera.position.z);
  const weapon = createWeapon({
    stats: () => player.stats,
    camera,
    world: scene,
    hits,
    canFire: () => input.engaged() && player.alive && !driving.car(),
    onAmmo: (ammo) => hud.set({ ammo }),
    onDamage: (r) => {
      feedback.hit = 1;
      feedback.hitKill = r.killed;
    },
    player: {
      chest: (out) => player.chest(out),
      blast: ({ damage, push }, onlyPlayer) => {
        if (driving.car()) {
          if (onlyPlayer) player.takeDamage(damage); // goes to the car; any other explosion has already hurt it
          else if (driving.car()?.type.bike && damage > 0) blowUp(() => player.hurt(damage));
          return;
        }
        if (dash.active()) return;
        movement.shove(push.x, push.z);
        if (damage > 0) blowUp(() => player.takeDamage(damage));
      },
    },
    onShot: () => {
      // a short buzz per shot on touch phones that can (Android; iOS has no vibration API)
      if (touchMode && TOUCH.fireVibrate > 0) navigator.vibrate?.(TOUCH.fireVibrate);
    },
    view: { simpleMaterials: quality.simpleMaterials, muzzleLight: quality.muzzleLight },
  });
  const progression = createProgression();
  const earnings = createEarnings(map.foes.pay);
  const survived = () => director.threat().horde - 1; // hordes
  const showMoney = () => {
    const money = earnings.total(survived());
    if (money !== hud.get().money) hud.set({ money });
  };
  const payOut = () => profile.earn(earnings.payOut(survived())); // the run is over
  const withWeapon = (s: PlayerStats): PlayerStats => ({ ...s, ...weaponAt(WEAPONS[weapon.ammo().weapon], s) }); // for the level-up menu
  let choices = 0; // cards he has yet to take, one per level
  const gainXp = (xp: number) => {
    const levels = progression.add(xp);
    const progress = progression.get();
    if (levels > 0) {
      player.levelUp(progress.level);
      choices += levels;
      hud.set({ maxHp: player.stats.maxHp });
    }
    hud.set({ progress });
  };
  // The weapons he does not carry, the most likely to be offered first. One he drops goes to the end.
  let queue: readonly WeaponId[] = WEAPON_ORDER;
  const weaponDraw = () => {
    queue = requeue({ queue, all: WEAPON_ORDER, taken: weapon.ammo().owned });
    return { queue, ratio: UPGRADES.drawRatio };
  };
  // The level-up menu: the world stops until he takes a card, then the next one if he gained several levels.
  const openUpgrade = () => {
    const { level } = progression.get();
    const cards = player.healthCards;
    hud.set({
      upgrade: {
        level, choices,
        from: withWeapon(statsAt(level - choices, cards, player.implants)), to: withWeapon(player.stats),
        nextMaxHp: statsAt(level, cards + 1, player.implants).maxHp,
        offers: offer(draw(weaponDraw())),
      },
    });
    input.release();
  };
  const takeUpgrade = (u: Upgrade, slot?: number) => {
    if (!hud.get().upgrade) return;
    if (u.kind === "weapon") {
      if (!weapon.give(u.id, slot)) return; // no free slot and none to drop: the menu stays
    } else {
      player.addHealthCard();
      hud.set({ maxHp: player.stats.maxHp });
    }
    choices--;
    if (choices > 0) return openUpgrade();
    hud.set({ upgrade: null });
    input.engage(); // this runs inside the click on the card
  };
  const gotKill = (xp: number) => {
    hud.set({ kills: hud.get().kills + 1 });
    earnings.kill(xp);
    gainXp(xp);
  };
  const onKill = (type: EnemyType) => gotKill(type.xp);
  const onCover = weapon.sparks;
  const { tiers, crewFrom, helicopter: flown } = map.foes;
  const foes = peopleOf(map.foes);
  const someone = (tier: number) => tiers[tier][Math.floor(Math.random() * tiers[tier].length)];
  const director = createDirector(Math.random, crewFrom, flown, { closed: tiers.flatMap((types, tier) => (types.length ? [] : [tier])), rows: map.foes.places, boss: map.foes.boss, table: map.foes.stars, base: map.foes.base, boost: map.foes.boost });
  const bring = (tier: number) => {
    const one = someone(tier);
    if (isMachine(one)) machines.spawn(one, director.boost());
    else squad.spawn(one, director.boost());
  };
  // Everybody on the street or on his way in a police car, of each tier.
  const alive = () => {
    const aboard = patrols.aboard();
    const street = squad.alive(); // by type, in the order of `foes`
    return tiers.map((types, tier) => aboard[tier] + types.reduce((n, type) => n + (isMachine(type) ? machines.alive(type) : street[foes.indexOf(type)]), 0));
  };
  const relief = (type: EnemyType) => {
    const tier = director.relief(tiers.findIndex((types) => types.includes(type)), alive());
    const next = tier === null ? null : someone(tier);
    return !next || isMachine(next) ? null : { type: next, boost: director.boost() }; // a machine does not come in the place of a man
  };
  const shine = new THREE.Color(...EYES_FX.color);
  const squad = createSquad({ shine, types: foes, target: player, onKill, relief, world: scene, hits, cover, onCover, rects, nav: map.footNav ?? map.nav, pushOut: (p, r, slide) => [fleet.pushOut(p, r, slide), machines.pushOut(p, r, -Infinity)].includes(true), block: (p, r) => fleet.block(p, r), runOver: (p, r, dt) => {
    const crash = fleet.runOver(p, r, dt);
    return crash && { ...crash, credit: hacks.drives(crash.car) || !patrols.drives(crash.car) };
  }, simpleMaterials: quality.simpleMaterials, blobShadow: quality.shadows !== "live" });
  const helicopter = createHelicopter({ shine, world: scene, hits, rects, nav: map.nav, cover, onCover, target: player, explode: weapon.explode, onCrash: () => {
    director.helicopterDown();
    gotKill(HELICOPTER.xp);
  }, simpleMaterials: quality.simpleMaterials, liveShadows: quality.shadows === "live" });
  const bodies = () => [...squad.bodies(), ...machines.bodies()];
  const drones = createDrones({ shine, world: scene, hits, rects, nav: map.nav, cover, onCover, target: player, people: bodies, explode: weapon.explode, onKill: () => gotKill(DRONES.xp), simpleMaterials: quality.simpleMaterials, liveShadows: quality.shadows === "live" });
  const dust = map.sand ? createDust(scene, quality.simpleMaterials) : null;
  // Everybody's feet and wheels; the machines raise theirs themselves.
  const raiseDust = (dt: number) => {
    if (!dust) return;
    if (!driving.car() && !movement.airborne()) {
      const { x, z } = player.facing(look).setY(0).normalize();
      dust.trail(player, { x: camera.position.x + x * DUST.ahead, z: camera.position.z + z * DUST.ahead }, DUST.player);
    }
    for (const { body } of squad.standing()) dust.trail(body, body.getWorldPosition(look), DUST.walker);
    for (const car of fleet.cars) {
      if (!car.moving || car.type.bike) continue; // the motorcycles raise theirs themselves
      for (const side of [-1, 1]) dust.trail(wheelOf(car, side), car.toWorld({ x: side * car.type.half.x * 0.8, z: -car.type.wheelbase / 2 }), DUST.car);
    }
    dust.update(Math.min(dt, 0.05), camera);
  };
  const wheels = new WeakMap<Car, [object, object]>(); // a trail each
  const wheelOf = (car: Car, side: number) => {
    const pair = wheels.get(car) ?? [{}, {}];
    wheels.set(car, pair);
    return pair[side < 0 ? 0 : 1];
  };
  const machines = createMachines(map.foes, {
    dust, shine, world: scene, hits, rects, nav: map.nav, bigNav: map.bigNav ?? map.nav, cover, onCover, target: player, explode: weapon.explode, onKill: gotKill,
    feet: () => movement.feet(),
    fleet: () => fleet,
    driven: () => driving.car(),
    onBossDown: () => director.bossDown(),
    collide: (car, speed) => {
      if (driving.car() !== car || !car.type.bike) return;
      car.takeDamage(crashDamage(speed) * car.type.bike.crashShare);
      if (!car.broken) offBike(car, speed);
    },
    ram: (damage, push) => {
      if (driving.car()) return player.takeDamage(damage); // goes to the car
      if (dash.active()) return;
      movement.shove(push.x, push.z);
      player.takeDamage(damage);
    },
    simpleMaterials: quality.simpleMaterials, liveShadows: quality.shadows === "live",
  });
  gfx.addViewmodel(weapon.scene);

  // ---- cars ----
  const poles: Rect[] = []; // filled with the street
  let shot: Car | null = null; // the car the player shot last: its health bar is up for a moment
  let shotT = 0;
  const fleet = createFleet({
    world: scene, visitors: [...PATROL.cars.map(({ type }) => ({ type, count: PATROL.pool })), ...(tiers.flat().some((one) => isMachine(one) && one === "urubu") ? [{ type: BIKE, count: LOOSE_BIKES.most }] : [])], viewer: camera.position, hits, map, rects, poles, simpleMaterials: quality.simpleMaterials, textureScale: quality.textureScale, liveShadows: quality.shadows === "live",
    onHit: (car) => {
      shot = car;
      shotT = CARS.shownTime;
    },
    onCrash: (car, speed, wall) => {
      if (wall) buildings.ram(car, speed);
      if (driving.car() !== car || car.broken) return; // a broken one blows up with him inside
      if (car.type.bike) offBike(car, speed);
      else player.hurt(driverDamage(speed));
    },
    onExplode: (car, at) => {
      patrols.exploded(car);
      weapon.explode(at, car.type.explosion ?? EXPLOSIONS.car);
      if (driving.car() === car) blowUp(() => player.kill());
    },
  });
  const offBike = (car: Car, speed: number) => {
    const damage = fallDamage(car, speed);
    if (damage === null) return;
    driving.fall();
    player.hurt(damage);
  };
  const look = new THREE.Vector3();
  const patrols = createPatrols({
    fleet, rects, nav: map.nav,
    target: () => player.position,
    facing: () => player.facing(look),
    getOut: (tier, boost, from) => squad.spawn(ENEMIES[tier], boost, from),
    onLost: (tier) => onKill(ENEMIES[tier]),
  });
  const driving = createDriving({
    camera, fleet, player, movement, rects,
    onChange: (car) => {
      if (car) hacks.letGo(car);
      weapon.aim(false);
      optics.aim(false);
      stance.reset();
      touch?.setDriving(!!car);
      gfx.setViewmodel(!car && state.mode === "fps");
    },
  });
  const inTheWay = createCover({ cars: fleet.cars, ground: fleet.ground, ignore: driving.car });
  const hacks = createHacks({ world: scene, camera, hits, fleet, drones, cover, onFoot: () => player.alive && !driving.car(), driven: driving.car });
  const hook = createHook({
    world: scene, camera, movement, hits, rects, cover, fleet, drones, people: bodies,
    onHit: (results) => {
      if (!results.length) return;
      feedback.hit = 1;
      feedback.hitKill = results.some((r) => r.killed);
    },
    onLand: () => {
      jumpFx.land(feet(), JUMP_FX.fullSpeed / 2);
      weapon.land(0.5);
    },
  });
  const optics = createOptics({
    camera, hits, cover,
    prey: () => [
      ...squad.standing().map(({ body, head, chest }) => ({ marks: [{ at: head, box: head, weak: true }, { at: chest, box: body }], range: PLAYER.eyes.range })),
      ...drones.flying().map(({ box }) => ({ marks: [{ at: box, box }], range: PLAYER.eyes.range })),
      ...machines.marks().map((marks) => ({ marks, range: PLAYER.eyes.range })),
      { marks: helicopter.marks(), range: PLAYER.eyes.airRange },
    ],
    show: (k) => {
      gfx.setFocus(k);
      for (const seen of [squad, drones, machines, helicopter]) seen.highlight(k);
    },
  });
  const showEyes = () => {
    if (optics.charge() !== hud.get().eyes) hud.set({ eyes: optics.charge() });
  };
  const showHook = () => {
    const next = hook.hud();
    if (JSON.stringify(next) !== JSON.stringify(hud.get().hook)) hud.set({ hook: next });
  };
  const showHack = () => {
    const next = hacks.hud();
    const now = hud.get().hack;
    // tenths of a second are enough for the bars
    const text = (h: typeof next) => h && JSON.stringify([h.ram, h.prompt, h.loads.map((l) => [l.name, l.ram, l.left.toFixed(1)])]);
    if (text(next) !== text(now)) hud.set({ hack: next });
  };
  const showCar = (dt: number) => {
    shotT -= dt;
    const driven = driving.car();
    const near = driven || !player.alive ? null : fleet.nearest(camera.position);
    const car = driven ?? (shotT > 0 ? shot : null) ?? near;
    const next = car && { hp: Math.ceil(car.hp), maxHp: car.type.health, driving: !!driven, canEnter: !!near, kmh: driven ? Math.round(Math.abs(car.speed) * 3.6) : 0, bike: !!car.type.bike };
    const now = hud.get().car;
    if (next?.hp !== now?.hp || next?.driving !== now?.driving || next?.canEnter !== now?.canEnter || next?.kmh !== now?.kmh || next?.bike !== now?.bike) hud.set({ car: next });
  };

  const showBoss = () => {
    const p = helicopter.pilot();
    const next = p && p.state === "flying" ? { name: HELICOPTER.name, hp: Math.ceil(p.hp), maxHp: Math.ceil(p.maxHp), incoming: p.arriving } : machines.boss();
    const now = hud.get().boss;
    if (next?.hp !== now?.hp || next?.incoming !== now?.incoming) hud.set({ boss: next });
  };

  const showBuilding = () => {
    const next = buildings.hud();
    const now = hud.get().building;
    if (next?.hp !== now?.hp || next?.name !== now?.name) hud.set({ building: next });
  };

  const startPose = () => movement.enter(map.start.x, map.start.z, map.start.yaw);
  const STILL: MoveIntent = { forward: 0, strafe: 0, run: false };
  // One step of the world in first person.
  const simulate = (dt: number) => {
    const car = driving.car();
    const police = patrols.update(Math.min(dt, 0.05), car, hacks.drives);
    hacks.update(Math.min(dt, 0.05));
    const drivers = new Map([...police, ...hacks.drivers()]);
    let rising = false;
    let surfing = false;
    if (car) dash.stop();
    const dashed = dash.update(Math.min(dt, 0.05));
    if (car) {
      driving.update(dt, input.intent(), drivers);
      hook.update(Math.min(dt, 0.05), false);
    }
    else {
      const board = movement.airborne() ? null : fleet.under(camera.position, movement.feet() + 0.05);
      const carried = board && surf(board, camera.position);
      fleet.update(dt, drivers); // the car he has just left still rolls
      surfing = !!board && Math.hypot(board.vx, board.vz) >= PLAYER.surf.speed;
      const by = carried?.() ?? NOT_CARRIED;
      movement.carry(by, Math.min(dt, 0.05));
      weapon.carry(by);
      const intent = player.alive ? input.intent() : STILL;
      stance.update(Math.min(dt, 0.05), intent.run, { x: camera.position.x, z: camera.position.z, dir: player.facing(look) });
      const before = movement.feet();
      const pulled = hook.update(Math.min(dt, 0.05), player.alive);
      if (pulled) weapon.carry({ ...pulled, turn: 0 }); // not his steps
      const landed = pulled ? 0 : movement.update(dt, { ...intent, run: intent.run && !stance.crouched() }, dashed);
      if (landed) {
        jumpFx.land(feet(), landed);
        dust?.burst(camera.position, DUST.landing.size, Math.round(DUST.landing.clouds * Math.min(1, landed / DUST.landing.fullSpeed)), DUST.landing.speed);
        weapon.land(Math.min(1, landed / JUMP_FX.fullSpeed));
      }
      rising = !pulled && movement.airborne() && movement.feet() > before;
    }
    const turned = optics.update(Math.min(dt, 0.05), player.alive && !car);
    if (turned) weapon.carry({ x: 0, z: 0, turn: turned }); // not his hand on the mouse
    player.invulnerable = dash.active();
    jumpFx.update(Math.min(dt, 0.05), rising ? feet() : null);
    player.update(Math.min(dt, 0.05), car ? Math.abs(car.speed) : movement.speed(), surfing);
    weapon.update(dt);
    // through a scope the same hand movement turns the view less, as much as the picture is larger
    input.setLookScale(weapon.ammo().scoped ? camera.fov / RENDER.camera.fovFps : 1);
    if (player.alive) {
      const crew = director.patrol();
      if (crew) director.patrolSent(patrols.send(director.threat().stars, crew, director.boost()));
      for (const tier of director.update(Math.min(dt, 0.05), alive())) bring(tier);
      if (director.helicopter() && helicopter.send(director.boost())) director.helicopterSent();
      if (director.boss() && machines.sendBoss(director.bossBoost(), director.boost())) director.bossSent();
      const swarm = director.drones(drones.flying().length);
      if (swarm) drones.send(swarm, director.boost());
      const threat = director.threat();
      if (Math.floor(threat.time) !== Math.floor(hud.get().threat.time)) hud.set({ threat });
      if (threat.won && !won) win();
    }
    // they share the turns to shoot with the ones on foot
    drones.update(dt, Math.floor(director.shooters() * DRONES.turnShare));
    machines.update(dt, director.shooters() - drones.shooting(), camera);
    squad.update(dt, Math.max(1, director.shooters() - drones.shooting() - machines.shooting()));
    helicopter.update(dt);
    raiseDust(dt);
    buildings.update(dt, camera);
    showBuilding();
    showBoss();
    showCar(dt);
    showHack();
    showDash();
    showHook();
    showEyes();
    showMoney();
    if (deathT > 0 && (deathT -= dt) <= 0) showDeath();
  };

  // A new run: everything back to level 1. Also when first person starts.
  const startRun = () => {
    driving.drop();
    patrols.clear();
    fleet.reset();
    shotT = 0;
    deathT = 0;
    const { picked, levels, owned } = profile.get();
    player.reset({ bite: valueAt("bite", levels.bite), heart: valueAt("heart", levels.heart), armor: valueAt("armor", levels.armor), hands: valueAt("hands", levels.hands) });
    stance.reset();
    weapon.reset();
    progression.reset();
    earnings.reset();
    director.reset();
    squad.clear();
    helicopter.clear();
    drones.clear();
    machines.clear();
    dust?.clear();
    jumpFx.clear();
    dash.reset();
    hook.begin(owned.includes("hook"));
    optics.begin(valueAt("eyes", levels.eyes));
    hacks.begin({ ...picked, ram: valueAt("ram", levels.ram), speed: valueAt("speed", levels.speed) });
    buildings.reset();
    won = false;
    choices = 0;
    queue = WEAPON_ORDER;
    weaponDraw(); // the weapon he starts with leaves the queue
    hud.set({ hp: player.hp, maxHp: player.stats.maxHp, progress: progression.get(), upgrade: null, win: null, threat: director.threat(), kills: 0, money: 0, dead: false, car: null, boss: null, building: null, hack: hacks.hud(), canJump: owned.includes("superJump"), dash: owned.includes("dash") ? 1 : null, hook: hook.hud(), eyes: optics.charge() });
    startPose();
  };
  const restart = () => {
    startRun();
    input.engage();
    if (touchMode) void enterFullscreen(); // this runs inside the click on Restart
  };

  function setMode(m: Mode) {
    if (m === state.mode) return;
    state.mode = m;
    hud.set({ mode: m });
    if (m === "fps") {
      controls.enabled = false;
      camera.fov = RENDER.camera.fovFps;
      camera.far = quality.viewDistance;
      camera.updateProjectionMatrix();
      gfx.setShadowsLive(true);
      (scene.fog as THREE.FogExp2).density = quality.fogDensity;
      input.setActive(true);
      weapon.setActive(true);
      startRun();
      gfx.setViewmodel(true);
    } else {
      choices = 0;
      hud.set({ upgrade: null, win: null });
      driving.drop();
      dash.reset();
      hook.begin(false);
      optics.begin(0);
      gfx.setBlur?.(0);
      weapon.setActive(false);
      squad.clear();
      helicopter.clear();
      drones.clear();
      machines.clear();
      dust?.clear();
      hacks.clear();
      gfx.setViewmodel(false);
      input.setActive(false);
      camera.fov = RENDER.camera.fovOrbit;
      camera.far = RENDER.camera.far;
      camera.updateProjectionMatrix();
      gfx.setShadowsLive(false);
      lightning?.clear();
      music.pause();
      const dir = camera.getWorldDirection(new THREE.Vector3());
      controls.target.copy(camera.position).addScaledVector(dir, 20);
      controls.enabled = true;
      controls.update();
    }
  }

  // ---- world ----
  const lighting = addLighting(scene, map, hits, quality);
  const street = map.buildStreet({ shafts: quality.lampShafts, lampGlow: quality.lampGlow });
  scene.add(street.group);
  hits.addSolid(street.group);
  poles.push(...street.poles);
  const puddles = quality.puddles && map.puddles ? createPuddles(map.puddles, quality.rain > 0) : null;
  if (puddles) scene.add(puddles.mesh);
  if (quality.simpleMaterials) simplifyMaterials(scene); // street and ground; the models do it as they load
  else scene.environment = buildEnvironment(gfx.renderer);
  scene.environmentIntensity = RENDER.environmentIntensity;
  const neon = map.buildNeon();
  scene.add(neon.group);
  const haze = quality.haze > 0 ? createHaze({ lamps: street.lampHeads, neon: neon.points, leds: neon.leds }, quality, map.mist) : null;
  if (haze) scene.add(haze.mesh);
  const pools = createLightPools(scene, street.lampHeads, neon.points, quality);
  const rain = quality.rain > 0 ? createRain(camera, map, pools.lights, quality.rain, () => dom.height, map.sand ? RENDER.sand : RENDER.rain) : null;
  if (rain) scene.add(rain.group);
  const storm = quality.rain > 0 ? createStorm() : null;
  const lightning = storm ? createLightning(quality.viewDistance) : null;
  if (lightning) scene.add(lightning.mesh);
  const rainSound = map.sand ? createWindSound() : rain ? createRainSound() : null;
  const music = loopFile(map.music);
  const lots = createLots(scene, map.lots, hits, lotRects ? [] : rects, quality, RENDER.puddles.mirrorRange);
  const props = createLots(scene, map.props ?? [], hits, [], quality, RENDER.puddles.mirrorRange); // apart: the lots are what can fall

  let cityShadow = false; // the static shadow map has to be drawn again
  const buildings = createBuildings({
    world: scene, hits, rects, map, lots, open: lotRects, quality,
    person: () => camera.position,
    onCharge: playBlast,
    onShadow: () => {
      cityShadow = true;
    },
    onGone: (box) => {
      playBlast();
      const near = box.clone().expandByScalar(0.1);
      weapon.clearMarks((at) => near.containsPoint(at));
    },
    onCollapse: (box, hit) => {
      const on = (p: { x: number; z: number }, r: number, feet: number) =>
        feet > PLAYER.jump.step && feet < box.max.y + 0.3 && p.x > box.min.x - r && p.x < box.max.x + r && p.z > box.min.z - r && p.z < box.max.z + r;
      squad.crush((x, z, r, feet) => (on({ x, z }, r, feet) ? { x: 0, z: 0 } : null));
      if (!player.alive || driving.car() || !on(camera.position, PLAYER.radius, movement.feet())) return;
      if (Math.random() >= BUILDINGS.onRoof.burial) hit.add(player); // he gets out from under it
      blowUp(() => player.crush(BUILDINGS.onRoof.fall));
    },
    onFall: ({ under, hit }) => {
      squad.crush(under);
      const driven = driving.car();
      for (const car of fleet.cars) {
        if (car.broken || hit.has(car) || !car.circles().some((c) => under(c.x, c.z, c.r))) continue;
        hit.add(car);
        car.takeDamage(car === driven ? car.type.health * BUILDINGS.crush.car : car.hp);
      }
      if (driven || !player.alive || dash.active() || hit.has(player)) return;
      const feet = map.openLots ? movement.feet() : 0;
      if (feet > BUILDINGS.onRoof.rubble + 0.3 && !roofUnder(camera.position, PLAYER.radius, rects, feet + 0.01)) return; // still falling with it
      const push = under(camera.position.x, camera.position.z, PLAYER.radius, feet);
      if (!push) return;
      hit.add(player);
      movement.shove(push.x, push.z);
      blowUp(() => player.crush(BUILDINGS.crush.player));
    },
  });

  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO_PATH);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  // Nothing is drawn until the shader programs are built (gfx.warmup, below): drawing earlier would
  // compile them one by one, each one stalling the page.
  let warmed = false;
  let covered = false;

  (async () => {
    try {
      // the city, the pistol, the enemies and the cars load at the same time; all but the city may fail without
      // stopping the avenue
      const city = lots.load(loader, () => disposed);
      const [placed] = await Promise.all([
        city,
        props.load(loader, () => disposed),
        street.load?.(loader, quality.simpleMaterials).catch((err) => console.error("the models of the map failed to load", err)),
        buildings.load(loader, city).catch((err) => console.error("the fractured buildings failed to load", err)),
        weapon.load(loader, scene.environment as THREE.Texture | null).catch((err) => console.error("weapon failed to load", err)),
        squad.load(loader).catch((err) => console.error("enemies failed to load", err)),
        fleet.load(loader).catch((err) => console.error("cars failed to load", err)),
        helicopter.load(loader).catch((err) => console.error("the helicopter failed to load", err)),
        drones.load(loader).catch((err) => console.error("the drones failed to load", err)),
        machines.load(loader).catch((err) => console.error("the machines failed to load", err)),
      ]);
      if (!placed) return;
      if (state.mode === "fps") startRun(); // first person was started while the models were loading
      if (disposed) return;
      performance.mark("avenue-warmup-start");
      try {
        await gfx.warmup([...weapon.prewarm(), ...squad.prewarm(), ...helicopter.prewarm(), ...drones.prewarm(), ...machines.prewarm(), ...(dust ? [dust.prewarm()] : []), ...hacks.prewarm(), ...hook.prewarm(), ...buildings.prewarm()], weapon.scene);
      } catch (err) {
        console.warn("shader warm-up failed, they will build on first use", err);
      }
      performance.measure("avenue-warmup", "avenue-warmup-start");
      if (disposed) return;
      warmed = true;
      installDebug({ renderer: gfx.renderer, camera, quality, placed, lots, setView: moveCamera, fences: map.fences, input, movement, stance, setMode, weapon, squad, enemies: foes, hits, fleet, driving, patrols, buildings, helicopter, drones, machines, hacks, dash: inputEvents.onDash, jump: inputEvents.onJump, aim: inputEvents.onAim, aimTwice: inputEvents.onAimTwice, player: () => ({ hp: player.hp, dead: !player.alive, stats: player.stats, ...progression.get() }), gainXp, odds: () => chances(weaponDraw()), director, strike: () => { if (storm) lightning?.flash(storm.strike(), camera); }, step: (s) => { for (let t = 0; t < s; t += 1 / 30) simulate(1 / 30); } });
      hud.set({ status: "ready" });
      // the menu's "Play" button opens /city?mode=fps: start walking right away. On touch always: there is no toolbar to do it
      if (touch || new URLSearchParams(window.location.search).get("mode") === "fps") setMode("fps");
    } catch (err) {
      warmed = true; // show what there is under the error message
      if (!disposed) hud.set({ status: "error", message: err instanceof Error ? err.message : String(err) });
    }
  })();

  // ---- frame loop ----
  let last = performance.now();
  const shaken = new THREE.Vector3();
  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = (now - last) / 1000;
    const lastFrame = last;
    last = now;
    if (state.mode === "fps" && choices > 0 && player.alive && !menuOpen()) openUpgrade();
    // not engaged is a real pause (Esc or a lost pointer lock, the touch pause button, the app in the
    // background): the world waits
    const paused = !input.engaged() || menuOpen(); // the menu: the pointer lock ends a little later
    if (state.mode === "fps" && paused) onFeedback(feedback);
    else if (state.mode === "fps") {
      simulate(dt);
      feedback.hurt = Math.max(0, feedback.hurt - dt * HUD.hurtFade);
      feedback.hit = Math.max(0, feedback.hit - dt * HUD.hitFade);
      onFeedback(feedback);
    } else controls.update();
    pools.update(dt, state.mode === "fps" ? camera.position : controls.target);
    puddles?.update(now / 1000);
    if (street.update?.(now / 1000)) haze?.refresh();
    haze?.update(now / 1000);
    rain?.update(dt, camera.position);
    if (state.mode === "fps" && !paused) rainSound?.play();
    // it starts with his first step, not under the cutscene, and then goes on, softer while the world waits
    if (state.mode === "fps" && (!paused || music.on())) music.play(paused ? MUSIC.waiting : MUSIC.volume);
    if (storm && lightning && state.mode === "fps") {
      const played = paused ? 0 : dt;
      const { flash, thunder } = storm.update(played);
      if (thunder) playThunder(thunder);
      if (flash) lightning.flash(flash, camera);
      lightning.update(played, camera.position);
    }
    if (warmed && !covered) {
      lots.cull(camera);
      props.cull(camera);
      if (cityShadow) {
        cityShadow = false;
        for (const p of neon.points) p.off = p.lot >= 0 && !buildings.stands(p.lot);
        haze?.refresh();
        lots.showAll();
        props.showAll();
        gfx.redrawShadows();
      }
      fleet.draw(camera);
      const shake = state.mode === "fps" && !paused ? buildings.shake(camera.position, shaken) : null;
      if (shake) machines.shake(camera.position, shake);
      if (shake) camera.position.add(shake);
      gfx.render(puddles ? () => {
        if (rain) rain.group.visible = false;
        puddles.drawMirror(gfx.renderer, scene, camera);
        if (rain) rain.group.visible = true;
      } : undefined);
      if (shake) camera.position.sub(shake);
      perf.frame(now - lastFrame, performance.now() - now);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    touch,
    landscape: () => void enterLandscape(),
    setView(v) {
      setMode("orbit");
      moveCamera(v);
    },
    setMode,
    restart,
    takeUpgrade,
    flee,
    fight,
    selectWeapon: weapon.select,
    setResolution: gfx.setResolution,
    setCovered: (on) => {
      covered = on;
    },
    stats: () => ({ ...perf.sample(), ...gfx.stats() }),
    dispose() {
      if (!player.alive) payOut(); // he left between his death and the death screen
      disposed = true;
      cancelAnimationFrame(raf);
      weapon.dispose();
      squad.dispose();
      fleet.dispose();
      helicopter.dispose();
      drones.dispose();
      machines.dispose();
      dust?.dispose();
      hacks.dispose();
      jumpFx.dispose();
      hook.dispose();
      buildings.dispose();
      music.dispose();
      closeAudio();
      input.dispose();
      stopPortrait?.();
      stopRotation?.();
      pools.dispose();
      scene.remove(neon.group);
      disposeObject(neon.group);
      (scene.environment as THREE.Texture | null)?.dispose();
      controls.dispose();
      draco.dispose();
      lots.dispose();
      props.dispose();
      puddles?.dispose();
      haze?.dispose();
      rain?.dispose();
      lightning?.dispose();
      rainSound?.dispose();
      disposeObject(street.group);
      scene.remove(street.group);
      lighting.dispose();
      gfx.dispose();
      removeDebug();
    },
  };
}

// Touch controls when the main pointer is a finger. ?touch=1 or ?touch=0 forces the choice (touch=1
// on a desktop drives the touch controls with the mouse, one finger at a time).
function wantsTouch(): boolean {
  const forced = new URLSearchParams(window.location.search).get("touch");
  if (forced === "1" || forced === "0") return forced === "1";
  return window.matchMedia("(pointer: coarse)").matches;
}
