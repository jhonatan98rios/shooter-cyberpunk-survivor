import * as THREE from "three";
import { blastAt, type Blast } from "./blast";
import { quickRays } from "./ray-tree";

// What bullets can hit. One owner for the target lists, so nobody else pushes into or splices a
// shared array.
//
//   solid      buildings, street, ground: stop bullets and block an enemy's line of sight
//   all        solid + the hitboxes of creatures: what the player's weapon ray tests
//
// A creature (enemy, later cars) registers invisible hitboxes with a tag. The tag knows how to take
// damage, so the weapon never needs to know what it hit. A tagged object gets no bullet-hole decal.

export type HitResult = { head: boolean; killed: boolean };

export type HitTag = {
  part: "body" | "head";
  owner?: object; // of something so large that it has many hitboxes: a blast hurts it once, by the part it hit or by how near its hull is
  applyDamage: (amount: number, push?: { x: number; z: number }) => HitResult | null; // push: m/s a blast shoves it at. null: already dead, the bullet did nothing
};

// Buildings are drawn many at a time, so what was hit is told by the place and not by the object.
export type Structures = {
  bullet: (at: THREE.Vector3, amount: number) => void;
  blast: (centre: THREE.Vector3, blast: Blast) => void;
};

export type HitWorld = {
  solid: THREE.Object3D[];
  all: THREE.Object3D[];
  addSolid: (o: THREE.Object3D) => void;
  addHitbox: (o: THREE.Object3D, tag: HitTag) => void;
  removeHitbox: (o: THREE.Object3D) => void;
  tagOf: (o: THREE.Object3D) => HitTag | undefined;
  removeSolid: (o: THREE.Object3D) => void;
  setStructures: (s: Structures) => void; // who takes the damage of everything without a tag
  damage: (o: THREE.Object3D, amount: number, at?: THREE.Vector3) => HitResult | null; // damages whatever owns `o`, if anything, or the building at `at`
  blast: (centre: THREE.Vector3, blast: Blast, struck?: THREE.Object3D) => HitResult[]; // an explosion: reaches every creature in its radius (core/blast.ts). struck: what a missile flew into, which takes all its damage
};

// The place of a hitbox that is nearest to `p`.
function nearestOf(o: THREE.Object3D, p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const { geometry } = o as THREE.Mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return o.localToWorld(geometry.boundingBox!.clampPoint(o.worldToLocal(out.copy(p)), out));
}

export function createHitWorld(): HitWorld {
  const solid: THREE.Object3D[] = [];
  const all: THREE.Object3D[] = [];
  const tags = new WeakMap<THREE.Object3D, HitTag>();
  let structures: Structures | null = null;
  return {
    solid,
    all,
    addSolid(o) {
      quickRays(o);
      solid.push(o);
      all.push(o);
    },
    removeSolid(o) {
      for (const list of [solid, all]) {
        const i = list.indexOf(o);
        if (i >= 0) list.splice(i, 1);
      }
    },
    setStructures(s) {
      structures = s;
    },
    addHitbox(o, tag) {
      tags.set(o, tag);
      all.push(o);
    },
    removeHitbox(o) {
      const i = all.indexOf(o);
      if (i >= 0) all.splice(i, 1);
      tags.delete(o);
    },
    tagOf: (o) => tags.get(o),
    damage(o, amount, at) {
      const tag = tags.get(o);
      if (!tag && at) structures?.bullet(at, amount);
      return tag?.applyDamage(amount) ?? null;
    },
    blast(centre, blast, struck) {
      structures?.blast(centre, blast);
      const results: HitResult[] = [];
      const at = new THREE.Vector3();
      const direct = struck && tags.get(struck);
      if (direct?.owner) {
        const r = direct.applyDamage(blast.damage);
        if (r) results.push(r);
      }
      for (const o of [...all]) { // a copy: a death may take hitboxes out of the list
        const tag = tags.get(o);
        if (tag?.part !== "body") continue; // once per creature
        if (tag.owner && tag.owner === direct?.owner) continue;
        const hit = blastAt(centre, tag.owner ? nearestOf(o, centre, at) : o.getWorldPosition(at), blast);
        const r = hit && tag.applyDamage(o === struck ? blast.damage : hit.damage, hit.push);
        if (r) results.push(r);
      }
      return results;
    },
  };
}
