import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { randIn } from "../core/math";
import type { Enemy } from "./enemy";
import type { SkinnedSource } from "./load-skinned";
import type { ClipKey, EnemyType } from "./types";

const MIN_CLIP_RATE = 0.6; // slower than this looks like slow motion
const FLAIL = 0.6; // rad: how far loose limbs swing about on the way down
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

// A bone that goes loose in a fall: from the pose he was hit in to a random one around his rest pose.
type LimpBone = { bone: THREE.Object3D; swing: number; rest: THREE.Quaternion; from: THREE.Quaternion; to: THREE.Quaternion; axis: THREE.Vector3 };

const turn = new THREE.Quaternion();

const CHEST = 0.77; // its height as a share of the head's

export class EnemyView {
  readonly root = new THREE.Group(); // feet on the ground, front toward +Z
  readonly body: THREE.Mesh; // hitboxes: invisible, registered by the squad in the HitWorld
  readonly head: THREE.Mesh;
  readonly chest = new THREE.Object3D(); // only a place, to aim at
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
  private limp: LimpBone[] = [];
  private falling = false;
  private dead = false;
  private skins: { mesh: THREE.Mesh; alive: THREE.Material }[] = [];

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
        this.skins.push({ mesh: o, alive: o.material });
        o.castShadow = !shared.blob;
      }
    });
    this.root.rotation.order = "YXZ"; // yaw first, then the fall about the local X axis
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const [name, swing] of Object.entries(type.limp)) {
      const bone = this.model.getObjectByName(name);
      if (bone) this.limp.push({ bone, swing, rest: bone.quaternion.clone(), from: new THREE.Quaternion(), to: new THREE.Quaternion(), axis: new THREE.Vector3() });
    }

    this.body = new THREE.Mesh(shared.bodyGeo, shared.hitMat);
    this.body.position.y = type.hitbox.body.y;
    this.head = new THREE.Mesh(shared.headGeo, shared.hitMat);
    this.head.position.y = type.hitbox.head.y;
    this.chest.position.y = type.hitbox.head.y * CHEST;
    this.root.add(this.body, this.head, this.chest);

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
    this.root.position.set(e.x, e.feet + e.fall * this.type.lying, e.z);
    this.root.rotation.y = e.yaw;
    this.root.rotation.x = -e.fall * (Math.PI / 2);
    if (this.blob) this.blob.visible = e.fall === 0 && !e.air; // it would tilt with the falling body
    this.goLimp(e.fall);
  }

  // No death clip: the animation stops where it was and the body flops like a rag doll. fall: 0 standing, 1 on the ground.
  private goLimp(fall: number) {
    if (fall === 0 && !this.falling) return;
    if (!this.falling) {
      for (const l of this.limp) {
        l.from.copy(l.bone.quaternion);
        l.axis.randomDirection();
        l.to.copy(l.rest).multiply(turn.setFromAxisAngle(l.axis, randIn([-l.swing, l.swing])));
      }
    }
    this.falling = fall > 0; // back on his feet: exactly the pose the animation left, which goes on from there
    for (const l of this.limp) {
      const flail = l.swing * FLAIL * Math.sin(fall * Math.PI * 3) * (1 - fall);
      l.bone.quaternion.slerpQuaternions(l.from, l.to, fall).multiply(turn.setFromAxisAngle(l.axis, flail));
    }
  }

  // His colours alive, or the ones of a body.
  setDead(dead: boolean) {
    if (dead === this.dead) return;
    this.dead = dead;
    for (const { mesh, alive } of this.skins) mesh.material = (dead && this.source.dead.get(alive)) || alive;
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
    // the legs keep up with his speed; side steps are slow whoever he is
    const speed = strafing ? this.type.strafe.speed : this.type.walkSpeed;
    next.timeScale = key === "walk" || key === "fireWalk" ? Math.min(MAX_CLIP_RATE, Math.max(MIN_CLIP_RATE, speed / this.type.walkClipSpeed)) : 1;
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
    for (const l of this.limp) l.bone.quaternion.copy(l.rest);
    this.falling = false;
    this.setDead(false);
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
