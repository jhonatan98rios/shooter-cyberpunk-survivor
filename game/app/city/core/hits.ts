import * as THREE from "three";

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
  applyDamage: (amount: number) => HitResult | null; // null: already dead, the bullet did nothing
};

export type HitWorld = {
  solid: THREE.Object3D[];
  all: THREE.Object3D[];
  addSolid: (o: THREE.Object3D) => void;
  addHitbox: (o: THREE.Object3D, tag: HitTag) => void;
  removeHitbox: (o: THREE.Object3D) => void;
  tagOf: (o: THREE.Object3D) => HitTag | undefined;
  damage: (o: THREE.Object3D, amount: number) => HitResult | null; // damages whatever owns `o`, if anything
  // An explosion: every creature within `radius` is hurt, `amount` at the centre down to BLAST_EDGE of it
  // at the edge. Walls do not stop it.
  blast: (centre: THREE.Vector3, radius: number, amount: number) => HitResult[];
};

const BLAST_EDGE = 0.3;

// What an explosion does at `distance` from its centre; 0 out of its radius.
export function blastDamage(distance: number, radius: number, amount: number): number {
  return distance <= radius ? amount * (1 - (1 - BLAST_EDGE) * (distance / radius)) : 0;
}

export function createHitWorld(): HitWorld {
  const solid: THREE.Object3D[] = [];
  const all: THREE.Object3D[] = [];
  const tags = new WeakMap<THREE.Object3D, HitTag>();
  return {
    solid,
    all,
    addSolid(o) {
      solid.push(o);
      all.push(o);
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
    damage: (o, amount) => tags.get(o)?.applyDamage(amount) ?? null,
    blast(centre, radius, amount) {
      const results: HitResult[] = [];
      const at = new THREE.Vector3();
      for (const o of [...all]) { // a copy: a death may take hitboxes out of the list
        const tag = tags.get(o);
        if (tag?.part !== "body") continue; // once per creature
        const damage = blastDamage(o.getWorldPosition(at).distanceTo(centre), radius, amount);
        const r = damage > 0 ? tag.applyDamage(damage) : null;
        if (r) results.push(r);
      }
      return results;
    },
  };
}
