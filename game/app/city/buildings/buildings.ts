import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BUILDINGS, DESTRUCTIBLE, type Destructible } from "../config/buildings";
import type { Car } from "../cars/car";
import { crashDamage } from "../cars/crash";
import type { Quality } from "../config/quality";
import type { Rect } from "../core/collision";
import type { HitWorld } from "../core/hits";
import { simplifyMaterials } from "../core/simple-materials";
import { disposeObject, type WarmItem } from "../core/three-utils";
import { createSmoke } from "../fx/smoke";
import { LOT_Y } from "../config/world";
import type { CityMap } from "../maps/types";
import { dressModel, type Lots, type Placed } from "../world/lots";
import { blastDamage, isAt, isOnStreet, isRammed, isUnder, reach } from "./building";
import { createDust, type Dust } from "./dust";
import { createFall, type Fall, type FallingBlock, type Rapier } from "./fall";
import { createRubble, prepareFractured, type Fractured, type Rubble } from "./fractured";

// The buildings that can be brought down (config/buildings.ts): their health, the fall and the ruin that is left.
//
//   whole     drawn with the rest of the city (world/lots.ts), takes damage
//   waiting   out of health, but as many as can are coming down already
//   charged   charges go off for BUILDINGS.fuse; then the blocks take the place of the building
//   falling   physics; the blocks hurt whoever is under them
//   ruin      nothing moves. Blocks on a street stay solid for a while and then sink into the ground
//
// The lot itself stays closed to people all the time, so the edge of the map and the enemies' roads do not change.

type State = "whole" | "waiting" | "charged" | "falling" | "ruin";

type Building = {
  lot: number;
  type: Destructible;
  model: Fractured;
  placed: Placed;
  hp: number;
  state: State;
  time: number; // s in this state
  dust: Dust | null;
  fall: Fall | null;
  rubble: Rubble | null;
  solid: THREE.Mesh | null; // what bullets hit
  rects: Rect[]; // blocks people cannot walk through
  onStreet: { block: FallingBlock; from: number; to: number }[]; // the ones that will sink, and between which heights
  cleared: boolean;
  crushed: Set<object>; // who it has hit already
};

export type BuildingHud = { name: string; hp: number; maxHp: number };

export type Under = (x: number, z: number, radius: number) => { x: number; z: number } | null; // the way out from under a falling block, m/s; null: none there

export type Buildings = {
  load: (loader: GLTFLoader, city: Promise<unknown>) => Promise<void>; // city: done when the lots are placed
  update: (dt: number, camera: THREE.Camera) => void;
  ram: (car: Car, speed: number) => void; // a car ran into a wall, perhaps one of these, at this speed (m/s)
  hud: () => BuildingHud | null; // the one the player shot last, for a moment
  shake: (at: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3; // how far the picture is moved for somebody here
  demolish: (lot: number) => void; // at once, for tests
  reset: () => void; // every building whole again
  list: () => { lot: number; hp: number; state: State; x: number; z: number; rects: number; blocks: readonly FallingBlock[] }[]; // tests
  prewarm: () => WarmItem[];
  dispose: () => void;
};

type Opts = {
  world: THREE.Scene;
  hits: HitWorld;
  rects: Rect[]; // footprints: solid blocks are added while they lie on a street
  map: Pick<CityMap, "lots" | "nav" | "sidewalk">;
  lots: Lots; // of this map
  quality: Quality;
  person: () => { x: number; z: number }; // the player
  onFall: (crush: { under: Under; hit: Set<object> }) => void; // every frame of a fall: hurt whoever is under it and not in `hit` yet
  onCharge: () => void; // charges go off
  onGone: (box: THREE.Box3) => void; // the whole building is not there any more
  onShadow: () => void; // what casts a shadow has changed
};

export function createBuildings({ world, hits, rects, map, lots, quality, person, onFall, onCharge, onGone, onShadow }: Opts): Buildings {
  const smoke = createSmoke(world, { count: BUILDINGS.smokeCards[quality.simpleMaterials ? "simple" : "full"], fog: true, tint: BUILDINGS.smokeTint });
  const shadows = quality.shadows !== "off";
  const buildings: Building[] = [];
  const models: { root: THREE.Object3D; fractured: Fractured }[] = [];
  let rapier: Rapier | null = null;
  let shown: Building | null = null; // on the HUD
  let shownT = 0;
  let clock = 0;
  const size = new THREE.Vector3();
  const local = new THREE.Vector3();
  const inverse = new THREE.Quaternion();

  const enter = (b: Building, state: State) => {
    b.state = state;
    b.time = 0;
  };

  function damage(b: Building, amount: number) {
    if (b.state !== "whole" || amount <= 0) return;
    b.hp = Math.max(0, b.hp - amount);
    shown = b;
    shownT = BUILDINGS.shownTime;
    if (b.hp <= 0) enter(b, "waiting");
  }

  hits.setStructures({
    bullet(at, amount) {
      const b = buildings.find((q) => q.state === "whole" && isAt(q.placed.box, at));
      if (b) damage(b, amount * BUILDINGS.bulletShare);
    },
    blast(centre, blast) {
      for (const b of buildings) if (b.state === "whole") damage(b, blastDamage(b.placed.box, centre, blast));
    },
  });

  const setRects = (b: Building, next: Rect[]) => {
    for (const r of b.rects) rects.splice(rects.indexOf(r), 1);
    b.rects = next;
    rects.push(...next);
  };

  const footprint = ({ position }: FallingBlock, half: THREE.Vector3, k = 1): Rect => ({ x0: position.x - half.x * k, x1: position.x + half.x * k, z0: position.z - half.z * k, z1: position.z + half.z * k });

  // The blocks that lie still on a street are walls. Not one the player stands in: he would be thrown out of it.
  function blockStreet(b: Building) {
    const p = person();
    setRects(b, b.fall!.blocks.flatMap((q) => {
      reach(q, size);
      if (q.speed > 0.6 || q.position.y - size.y > 1.8) return [];
      const r = footprint(q, size, 0.8); // turned blocks do not fill their boxes
      const inside = p.x > r.x0 - 0.5 && p.x < r.x1 + 0.5 && p.z > r.z0 - 0.5 && p.z < r.z1 + 0.5;
      const known = b.rects.some((o) => Math.abs(o.x0 - r.x0) < 0.5 && Math.abs(o.z0 - r.z0) < 0.5);
      return isOnStreet(r, map.nav.roads, map.sidewalk) && (known || !inside) ? [r] : [];
    }));
  }

  function setSolid(b: Building, on: boolean) {
    if (b.solid) hits.removeSolid(b.solid);
    b.solid = on ? b.rubble!.settle() : null;
    if (b.solid) hits.addSolid(b.solid);
    onShadow();
  }

  function release(b: Building) {
    const { place, box } = b.placed;
    const centre = new THREE.Vector3().setFromMatrixPosition(place);
    // the buildings around it hold the blocks, as if they had no roof to land on; ruins are low
    const solids = lots.placed().filter((o) => o !== b.placed && o.box.distanceToPoint(centre) < 90).map((o) => {
      const other = buildings.find((q) => q.placed === o);
      return new THREE.Box3(o.box.min, new THREE.Vector3(o.box.max.x, other?.rubble ? 4 : 200, o.box.max.z));
    });
    b.fall = createFall(rapier!, b.model.blocks, { ...BUILDINGS.fall, ...b.type.fall }, place, solids, LOT_Y);
    b.rubble = createRubble(b.model, shadows);
    b.rubble.show(b.fall.blocks);
    world.add(b.rubble.group);
    lots.setGone(b.lot, true);
    onGone(box);
    onShadow();
    enter(b, "falling");
  }

  function updateOne(b: Building, dt: number) {
    const before = b.time;
    b.time += dt;
    if (b.state === "charged") {
      const done = (t: number) => Math.min(1, Math.max(0, t / (BUILDINGS.fuse - 0.12))); // the last smoke is up before the swap
      b.dust!.charges(done(before), done(b.time));
      if (b.time >= BUILDINGS.fuse) release(b);
    } else if (b.state === "falling") {
      const fall = b.fall!;
      fall.update(dt);
      b.dust!.fall(fall.time(), dt, fall.blocks);
      b.rubble!.show(fall.blocks);
      const fast = fall.blocks.filter((q) => q.speed > BUILDINGS.crush.minSpeed);
      if (fast.length) onFall({ hit: b.crushed, under: (x, z, r) => {
        const over = fast.find((q) => isUnder(q, x, z, r, local, inverse));
        if (!over) return null;
        const away = local.set(x, 0, z).sub(over.position).setY(0);
        if (away.lengthSq() < 0.01) away.set(1, 0, 0);
        away.setLength(BUILDINGS.crush.shove);
        return { x: away.x, z: away.z };
      } });
      if (Math.floor(b.time * 4) !== Math.floor(before * 4)) blockStreet(b);
      if (fall.done()) {
        for (const q of fall.blocks) q.speed = 0;
        fall.dispose();
        blockStreet(b);
        setSolid(b, true);
        b.onStreet = fall.blocks.filter((q) => isOnStreet(footprint(q, reach(q, size)), map.nav.roads, map.sidewalk)).map((block) => ({ block, from: block.position.y, to: LOT_Y + BUILDINGS.street.leftover - reach(block, size).y }));
        b.cleared = b.onStreet.length === 0;
        enter(b, "ruin");
      }
    } else if (b.state === "ruin" && !b.cleared) {
      const { clearAfter, sinkTime } = BUILDINGS.street;
      const k = Math.min(1, (b.time - clearAfter) / sinkTime);
      if (k <= 0) {
        blockStreet(b); // one the player stood in becomes solid once he is out
        return;
      }
      if (before <= clearAfter) {
        setRects(b, []);
        for (const { block: { position: p } } of b.onStreet) {
          smoke.add({ at: new THREE.Vector3(p.x, 1.5, p.z), vel: new THREE.Vector3(0, 1, 0), drag: 1, size: [3, 6], life: 4, shade: 0.9 });
        }
      }
      for (const s of b.onStreet) s.block.position.y = THREE.MathUtils.lerp(s.from, s.to, k * k);
      b.rubble!.show(b.fall!.blocks);
      if (k === 1) {
        b.cleared = true;
        setSolid(b, true);
      }
    }
  }

  const busy = (b: Building) => b.state === "charged" || b.state === "falling";

  return {
    async load(loader, city) {
      const [module, ...loaded] = await Promise.all([
        import("@dimforge/rapier3d-compat"),
        ...Object.entries(DESTRUCTIBLE).filter(([asset]) => map.lots.some((l) => l.asset === asset)).map(async ([asset, type]) => {
          const { scene } = await loader.loadAsync(type.model);
          dressModel(scene);
          if (quality.simpleMaterials) simplifyMaterials(scene);
          return { asset, type, root: scene as THREE.Object3D, fractured: prepareFractured(scene) };
        }),
      ]);
      await Promise.all([module.default.init(), city]);
      rapier = module.default;
      for (const { asset, type, root, fractured } of loaded) {
        models.push({ root, fractured });
        // A rehearsal nobody sees: the first run of the physics is several times slower than the next ones.
        const rehearsal = createFall(rapier, fractured.blocks, { ...BUILDINGS.fall, ...type.fall });
        for (let i = 0; i < 10; i++) rehearsal.update(1 / 60);
        rehearsal.dispose();
        lots.placed().forEach((placed, lot) => {
          if (placed.asset !== asset) return;
          buildings.push({ lot, type, model: fractured, placed, hp: type.health, state: "whole", time: 0, dust: null, fall: null, rubble: null, solid: null, rects: [], onStreet: [], cleared: false, crushed: new Set() });
        });
      }
    },
    update(dt, camera) {
      dt = Math.min(dt, 0.05);
      clock += dt;
      shownT -= dt;
      for (const b of buildings) {
        if (b.state === "waiting" && buildings.filter(busy).length < BUILDINGS.atOnce) {
          b.dust = createDust(smoke, b.model.size, b.placed.place, 5501 + b.lot);
          onCharge();
          enter(b, "charged");
        }
        if (b.state !== "whole" && b.state !== "waiting") updateOne(b, dt);
      }
      smoke.update(dt, camera);
    },
    ram(car, speed) {
      const b = buildings.find((q) => q.state === "whole" && isRammed(q.placed.box, car.circles()));
      if (b) damage(b, crashDamage(speed) * BUILDINGS.carShare);
    },
    hud: () => (shown && shownT > 0 ? { name: shown.type.name, hp: Math.ceil(shown.hp), maxHp: shown.type.health } : null),
    shake(at, out) {
      out.set(0, 0, 0);
      const S = BUILDINGS.shake;
      for (const b of buildings) {
        if (!busy(b)) continue;
        const t = b.state === "charged" ? b.time : BUILDINGS.fuse + b.time;
        const far = Math.hypot(b.placed.box.min.x - at.x, b.placed.box.min.z - at.z);
        const k = S.size * Math.max(0, 1 - t / S.time) * Math.max(0, 1 - far / S.reach);
        out.x += Math.sin(clock * 45) * k;
        out.y += Math.sin(clock * 60 + 1.3) * k * 0.7;
        out.z += Math.cos(clock * 52) * k;
      }
      return out;
    },
    demolish(lot) {
      const b = buildings.find((q) => q.lot === lot);
      if (b) damage(b, b.hp);
    },
    reset() {
      for (const b of buildings) {
        if (b.state === "falling") b.fall!.dispose();
        setRects(b, []);
        if (b.solid) hits.removeSolid(b.solid);
        b.rubble?.dispose();
        lots.setGone(b.lot, false);
        Object.assign(b, { hp: b.type.health, state: "whole", time: 0, dust: null, fall: null, rubble: null, solid: null, onStreet: [], cleared: false });
        b.crushed.clear();
      }
      shownT = 0;
      smoke.clear();
      onShadow();
    },
    list: () => buildings.map((b) => ({ lot: b.lot, hp: b.hp, state: b.state, x: (b.placed.box.min.x + b.placed.box.max.x) / 2, z: (b.placed.box.min.z + b.placed.box.max.z) / 2, rects: b.rects.length, blocks: b.fall?.blocks ?? [] })),
    prewarm: () => [...models.map(({ fractured }) => {
      const r = createRubble(fractured, shadows);
      return { object: r.group, release: r.dispose };
    }), smoke.prewarm()],
    dispose() {
      for (const b of buildings) {
        if (b.state === "falling") b.fall!.dispose();
        b.rubble?.dispose();
      }
      buildings.length = 0;
      for (const { root, fractured } of models) {
        fractured.parts.forEach((p) => p.geometry.dispose());
        disposeObject(root);
      }
      smoke.dispose();
    },
  };
}
