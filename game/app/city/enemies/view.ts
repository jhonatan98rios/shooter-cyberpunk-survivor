import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { randIn } from "../core/math";
import type { Enemy } from "./enemy";
import type { SkinnedSource } from "./load-skinned";
import type { ClipKey, EnemyType } from "./types";

const MAX_CLIP_RATE = 2.4; // legs faster than this look like a cartoon: past it the feet slide

// What one enemy looks like: the skinned model, its animations, invisible hitboxes and the muzzle
// flash. It draws the state of an `Enemy` and has no gameplay rules.

export type SharedAssets = {
  bodyGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  hitMat: THREE.Material;
  flashMat: THREE.SpriteMaterial;
  blob: THREE.Mesh | null; // spot shadow to clone, where the quality tier has no real shadows
};

export class EnemyView {
  readonly root = new THREE.Group(); // feet on the ground, front toward +Z
  readonly body: THREE.Mesh; // hitboxes: invisible, registered by the squad in the HitWorld
  readonly head: THREE.Mesh;
  anim = ""; // name of the clip playing
  private type: EnemyType;
  private source: SkinnedSource;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private blob: THREE.Mesh | null = null;
  private flash: THREE.Sprite;
  private flashT = 0;
  private muzzleLocal: THREE.Vector3;

  constructor(source: SkinnedSource, type: EnemyType, shared: SharedAssets) {
    this.type = type;
    this.source = source;
    this.muzzleLocal = new THREE.Vector3(...type.muzzle);
    this.model = cloneSkinned(source.scene);
    this.model.scale.setScalar(source.scale);
    this.model.position.y = source.lift;
    this.model.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.material = source.materials.get(o.material) ?? o.material;
        o.castShadow = true;
      }
    });
    this.root.rotation.order = "YXZ"; // yaw first, then the fall about the local X axis
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);

    this.body = new THREE.Mesh(shared.bodyGeo, shared.hitMat);
    this.body.position.y = type.hitbox.body.y;
    this.head = new THREE.Mesh(shared.headGeo, shared.hitMat);
    this.head.position.y = type.hitbox.head.y;
    this.root.add(this.body, this.head);

    this.flash = new THREE.Sprite(shared.flashMat);
    this.flash.position.copy(this.muzzleLocal).z += type.flash.forward;
    this.flash.scale.setScalar(0.35);
    this.flash.visible = false;
    this.root.add(this.flash);

    if (shared.blob) {
      this.blob = shared.blob.clone(); // shares geometry and material
      this.root.add(this.blob);
    }
  }

  // Copies the enemy's place and facing onto the model; one who is dead or knocked over lies down.
  sync(e: Enemy) {
    this.root.position.set(e.x, 0, e.z);
    this.root.rotation.y = e.yaw;
    this.root.rotation.x = -e.fall * (Math.PI / 2);
    if (this.blob) this.blob.visible = e.fall === 0; // it would tilt with the falling body
  }

  play(key: ClipKey, strafing = false) {
    const name = this.type.clips[key];
    if (this.anim === name) return;
    const clip = this.source.clips.get(name);
    if (!clip) return;
    let next = this.actions.get(name);
    if (!next) {
      next = this.mixer.clipAction(clip);
      this.actions.set(name, next);
    }
    // side steps are slow whoever he is; walking keeps up with his speed
    next.timeScale = key === "walk" || (key === "fireWalk" && !strafing) ? Math.min(MAX_CLIP_RATE, this.type.walkSpeed / this.type.walkClipSpeed) : 1;
    next.reset().fadeIn(this.type.fade).play();
    this.actions.get(this.anim)?.fadeOut(this.type.fade);
    this.anim = name;
  }

  animate(dt: number) {
    this.mixer.update(dt);
  }

  // World position of the gun muzzle (call after `sync`).
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.root.localToWorld(out.copy(this.muzzleLocal));
  }

  fireFlash() {
    this.flashT = this.type.flash.time;
  }

  tickFlash(dt: number) {
    this.flashT = Math.max(0, this.flashT - dt);
    this.flash.visible = this.flashT > 0;
    if (this.flashT > 0) this.flash.scale.setScalar(randIn(this.type.flash.size));
  }

  hideFlash() {
    this.flash.visible = false;
  }

  // Off the street, to be used again for another enemy of the same type.
  park() {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.anim = "";
    this.flashT = 0;
    this.flash.visible = false;
  }

  // Frees what belongs to this clone. Geometry and materials are shared with the source model.
  dispose() {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.model.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); // its bone texture is per clone
    });
  }
}
