import * as THREE from "three";
import type { Carried } from "../player/surf";
import { JUMP_FX } from "../config/player";
import type { GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RENDER } from "../config/render";
import { EXPLOSION_FX as X } from "../config/explosions";
import { HANDS, SHOT_FX, WEAPONS, type WeaponId } from "../config/weapons";
import { angleDiff, easeInOut, randIn } from "../core/math";
import { glowTexture } from "../core/textures";
import { simplifyMaterials } from "../core/simple-materials";
import { disposeObject } from "../core/three-utils";
import { attachHands, type Hand, type HandSide } from "./hands";
import { pumpAt, pumpOpens, pumpShuts } from "./pump";
import type { WeaponType } from "./types";

// The weapons in the player's hands (hands.ts), one shown at a time: their own scene, its pose animation and the muzzle
// flash. The scene is never clipped by walls, never fogged and never shadowed: the renderer draws
// it as a second pass after the world with the depth buffer cleared. The animations are procedural
// (the hands only hold a finger pose): recoil, reload dip, walk bob, mouse sway, idle breathing, draw-in.
// All numbers are in config/weapons.ts.

export type Viewmodel = {
  scene: THREE.Scene; // render after the world with the depth cleared
  load: (loader: GLTFLoader, environment: THREE.Texture | null) => Promise<void>;
  setActive: (on: boolean) => void; // turning it on plays the draw-in
  show: (id: WeaponId) => void; // puts this weapon in the hands and plays the draw-in
  // dip: 0..1 how far down the reload has pulled the weapon. aiming: right button held and allowed.
  update: (dt: number, state: { aiming: boolean; dip: number }) => void;
  aimed: () => number; // 0 hip, 1 fully aimed
  carry: (by: Carried) => void; // he was carried: not his steps nor his hand, so the weapon does not bob or sway
  widen: (degrees: number) => void; // a wider view than usual, until told otherwise; not while aiming
  land: (hard: number) => void; // he came down from a jump: the weapon dips. hard: 0..1
  fire: (muzzleWorld: THREE.Vector3) => void; // recoil and muzzle flash; writes the muzzle position
  lightBlast: (at: THREE.Vector3) => void; // an explosion lights the city
  dispose: () => void;
};

export type ViewmodelOptions = {
  simpleMaterials?: boolean; // cheap materials (low and medium quality tiers)
  muzzleLight?: boolean; // a shot lights the city; without it the city has one light less to shade
  onPump?: (opens: boolean) => void; // the pump of the shotgun reached the back (true) or the front
};

const SCOPE_AT = 0.9; // the scope picture replaces the weapon when it is this much aimed
// Where a gun sits in the rig: one is in the centre, two are left and right of it.
const gunX = (type: WeaponType, i: number) => (type.dual ? (i ? -type.dual : type.dual) : 0);

function pointAt(model: THREE.Object3D, name: string) {
  const o = model.getObjectByName(name);
  if (!o) throw new Error(`a weapon has no "${name}" empty`);
  return o.getWorldPosition(new THREE.Vector3());
}

export function createViewmodel(camera: THREE.PerspectiveCamera, world: THREE.Object3D, { simpleMaterials = false, muzzleLight = true, onPump }: ViewmodelOptions = {}): Viewmodel {
  // One gun in the hands. Dual weapons have two, and they take turns.
  type Gun = { group: THREE.Group; muzzle: THREE.Vector3; slide?: THREE.Object3D; slideRest: number; hands: Map<HandSide, Hand>; kick: number; pump?: Pump };
  type Pump = { part: THREE.Object3D; rest: number; shotT: number; shell: THREE.Object3D; port: THREE.Vector3 }; // shotT: s since the shot
  type Held = { root: THREE.Group; guns: Gun[]; adsPos: THREE.Vector3 };
  const held = new Map<WeaponId, Held>();
  let id: WeaponId = "pistol";
  let nextGun = 0;
  let wider = 0;

  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.5;
  // without an environment map (simple materials) the sky light has to do its work too
  scene.add(new THREE.HemisphereLight(0x9a8cff, simpleMaterials ? 0x5a4a78 : 0x1c1636, simpleMaterials ? 5 : 1.6));
  const key = new THREE.DirectionalLight(0xb8c4ff, 2.2);
  key.position.set(-0.6, 1, 0.5);
  scene.add(key);
  const rim = new THREE.PointLight(0xff2a8a, 1.6, 3, 2);
  rim.position.set(0.5, 0.1, -0.2);
  scene.add(rim);

  const root = new THREE.Group(); // follows the camera exactly
  root.matrixAutoUpdate = false;
  const rig = new THREE.Group(); // animated pose, camera space
  root.add(rig);
  const muzzle = new THREE.Object3D();
  scene.add(root);
  scene.visible = false;

  const flashTex = glowTexture();
  const flashMat = new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const flash = new THREE.Sprite(flashMat);
  flash.visible = false;
  muzzle.add(flash);
  const flashLight = new THREE.PointLight(0xffb468, 0, 2.5, 2); // lights the hands
  muzzle.add(flashLight);
  // Light for the city: always present (intensity 0) so the light count never changes, or never.
  const worldLight = new THREE.PointLight(0xffb468, 0, 22, 2);
  if (muzzleLight) world.add(worldLight);

  let active = false;
  let aimT = 0; // 0 hip, 1 fully aimed
  let flashT = 0;
  let blastT = 0;
  let drawT = 1;
  let bobT = 0;
  let landT = 0; // 0..1, how far the landing still pushes the weapon down
  let swayX = 0;
  let swayY = 0;
  let clock = 0;
  let prevYaw = 0;
  let prevPitch = 0;
  let speed = 0;
  const prevPos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const restPos = new THREE.Vector3();
  const base = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  // The empty shell in the air. It is in the world, not in the hands: it falls down wherever he looks.
  const flying = { shell: null as THREE.Object3D | null, velocity: new THREE.Vector3(), spin: 0, left: 0 };
  const shells: THREE.Object3D[] = [];

  function buildPump(model: THREE.Object3D): Pump {
    const part = model.getObjectByName("pump");
    const shell = model.getObjectByName("shell");
    if (!part || !shell) throw new Error("a weapon with a pump needs the nodes pump and shell");
    const port = shell.position.clone();
    shell.visible = false;
    scene.add(shell);
    shells.push(shell);
    return { part, rest: part.position.z, shotT: Infinity, shell, port };
  }

  function dropShell() {
    if (flying.shell) flying.shell.visible = false;
    flying.shell = null;
  }

  function eject(gun: Gun, { shell, port }: Pump, { velocity: [right, up, forward], spin, life }: NonNullable<WeaponType["pump"]>["shell"]) {
    root.updateMatrixWorld(true);
    gun.group.localToWorld(shell.position.copy(port));
    gun.group.getWorldQuaternion(shell.quaternion);
    flying.velocity.set(right * randIn([0.85, 1.15]), up * randIn([0.85, 1.15]), -forward).applyQuaternion(camera.quaternion);
    flying.spin = spin * randIn([0.7, 1.3]);
    flying.left = life;
    flying.shell = shell;
    shell.visible = true;
  }

  function updateShell(dt: number, moved: THREE.Vector3) {
    if (!flying.shell) return;
    flying.left -= dt;
    if (flying.left <= 0) return dropShell();
    flying.velocity.y -= SHOT_FX.sparks.gravity * dt;
    flying.shell.position.add(moved).addScaledVector(flying.velocity, dt); // it keeps his speed
    flying.shell.rotateX(flying.spin * dt);
    flying.shell.rotateY(flying.spin * 0.3 * dt);
  }

  function build(type: WeaponType, gltf: GLTF, hand: GLTF): Held {
    const root = new THREE.Group();
    const guns = (type.dual ? [0, 1] : [0]).map((i): Gun => {
      const model = gltf.scene.clone(true);
      const group = new THREE.Group();
      group.position.x = gunX(type, i);
      const muzzle = pointAt(model, "muzzle"); // before it goes into the group: weapon space
      const hands = type.dual ? attachHands(model, hand, i ? [["L", "socket_R"]] : [["R", "socket_R"]]) : attachHands(model, hand);
      const slide = model.getObjectByName("slide");
      const pump = type.pump && buildPump(model);
      group.add(model);
      root.add(group);
      return { group, muzzle, slide, slideRest: slide?.position.z ?? 0, hands, kick: 0, pump };
    });
    const sight = pointAt(gltf.scene, "sight");
    const adsPos = type.dual ? new THREE.Vector3(...type.restPos) : new THREE.Vector3(-sight.x, -sight.y, -type.adsDistance - sight.z);
    root.traverse((o) => {
      o.frustumCulled = false;
    });
    return { root, guns, adsPos };
  }

  return {
    scene,
    async load(loader, environment) {
      const ids = Object.keys(WEAPONS) as WeaponId[];
      const assets = [...new Set(ids.map((k) => WEAPONS[k].asset))];
      const [hand, ...models] = await Promise.all([HANDS.model, ...assets.map((a) => `${a}.glb`)].map((url) => loader.loadAsync(url)));
      if (simpleMaterials) for (const g of [hand, ...models]) simplifyMaterials(g.scene);
      for (const k of ids) {
        const gear = build(WEAPONS[k], models[assets.indexOf(WEAPONS[k].asset)], hand);
        gear.root.visible = k === id;
        rig.add(gear.root);
        held.set(k, gear);
      }
      scene.environment = environment;
    },
    show(next) {
      const from = held.get(id);
      const to = held.get(next);
      if (from) from.root.visible = false;
      for (const g of from?.guns ?? []) if (g.pump) g.pump.shotT = Infinity; // put away half way: it is home when it comes back
      dropShell();
      if (to) to.root.visible = true;
      id = next;
      nextGun = 0;
      drawT = 0;
      aimT = 0;
      flashT = 0;
    },
    aimed: () => aimT,
    setActive(on) {
      if (on === active) return;
      active = on;
      scene.visible = on;
      if (on) {
        camera.updateMatrixWorld(true);
        prevPos.copy(camera.position);
        prevYaw = camera.rotation.y;
        prevPitch = camera.rotation.x;
        drawT = 0;
      } else {
        aimT = 0;
      }
    },
    update(dt, { aiming, dip }) {
      if (!active) return;
      const type = WEAPONS[id];
      const { view: V, flash: F } = type;
      const gear = held.get(id);
      clock += dt;
      camera.updateMatrixWorld(true);

      // movement speed and look rate drive bob and sway
      const moved = tmp.copy(camera.position).sub(prevPos);
      moved.y = 0;
      updateShell(dt, moved);
      speed = THREE.MathUtils.lerp(speed, dt > 0 ? Math.min(moved.length() / dt, V.speedCap) : 0, 1 - Math.exp(-V.speedSmooth * dt));
      prevPos.copy(camera.position);
      const yaw = camera.rotation.y;
      const pitch = camera.rotation.x;
      const dYaw = angleDiff(prevYaw, yaw);
      prevYaw = yaw;
      const dPitch = pitch - prevPitch;
      prevPitch = pitch;
      const k = 1 - Math.exp(-V.swayRate * dt);
      swayX = THREE.MathUtils.lerp(swayX, THREE.MathUtils.clamp(dt > 0 ? dYaw / dt : 0, -V.swayLimit, V.swayLimit), k);
      swayY = THREE.MathUtils.lerp(swayY, THREE.MathUtils.clamp(dt > 0 ? dPitch / dt : 0, -V.swayLimit, V.swayLimit), k);

      drawT = Math.min(1, drawT + dt / V.drawTime);
      aimT += ((aiming ? 1 : 0) - aimT) * (1 - Math.exp(-V.aimRate * dt));

      const hip = 1 - aimT * V.aimHipCut; // bob, sway and recoil shrink while aiming
      const kickAim = 1 - aimT * V.aimKickKeep;
      restPos.fromArray(type.restPos);
      base.lerpVectors(restPos, gear?.adsPos ?? restPos, aimT);
      const fov = THREE.MathUtils.lerp(RENDER.camera.fovFps + wider, type.aimFov, aimT);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      rig.visible = !(type.scope && aimT > SCOPE_AT);
      bobT += dt * (V.bobRate + speed * V.bobRateSpeed);
      const bob = Math.min(speed / V.bobSpeedFull, V.bobSpeedMax) * hip;
      const draw = 1 - easeInOut(drawT);
      landT *= Math.exp(-JUMP_FX.dip.decay * dt);
      const breathe = Math.sin(clock * V.breatheRate) * V.breatheSize;

      rig.position.set(
        base.x + Math.sin(bobT) * V.bobSide * bob - swayX * V.swayMove * hip + dip * V.dipSide,
        base.y + Math.abs(Math.cos(bobT)) * V.bobLift * bob + swayY * V.swayMove * hip + breathe - dip * V.dipDrop - draw * V.drawDrop - landT * JUMP_FX.dip.drop * hip,
        base.z,
      );
      rig.rotation.set(
        -dip * V.dipPitch + draw * V.drawPitch + swayY * V.swayPitch * hip,
        swayX * V.swayYaw * hip - dip * V.dipYaw,
        -dip * V.dipRoll + Math.sin(bobT) * V.bobRoll * bob,
      );
      root.matrix.copy(camera.matrixWorld);
      root.matrixWorldNeedsUpdate = true;
      const guns = gear?.guns ?? [];
      guns.forEach((g, i) => {
        g.kick *= Math.exp(-V.kickDecay * dt);
        g.group.position.set(gunX(type, i), -g.kick * V.kickLift * hip, g.kick * V.kickBack * kickAim);
        g.group.rotation.x = g.kick * V.kickPitch * kickAim;
        if (g.slide) g.slide.position.z = g.slideRest + g.kick * type.slideTravel;
        g.group.rotation.z = 0;
        if (g.pump && type.pump) {
          const before = g.pump.shotT;
          const now = (g.pump.shotT += dt);
          const back = pumpAt(type.pump, now);
          g.pump.part.position.z = g.pump.rest + back * type.pump.travel;
          g.group.rotation.x += back * type.pump.pitch * kickAim;
          g.group.rotation.z = back * type.pump.roll * kickAim;
          const passed = (at: number) => before < at && now >= at;
          if (passed(pumpOpens(type.pump))) {
            eject(g, g.pump, type.pump.shell);
            onPump?.(true);
          }
          if (passed(pumpShuts(type.pump))) onPump?.(false);
        }
      });
      // the elbows move with the weapon but do not turn with it: the wrists bend
      root.updateMatrixWorld(true);
      for (const g of guns)
        for (const [side, hand] of g.hands) hand.aimForearm(elbow.fromArray(HANDS.elbow[side]).add(rig.position).add(g.group.position).applyMatrix4(root.matrix));

      // muzzle flash
      flashT = Math.max(0, flashT - dt);
      const f = flashT / F.time;
      flash.visible = f > 0;
      if (f > 0) {
        flash.scale.setScalar(randIn(F.scale));
        flashMat.rotation = Math.random() * Math.PI;
      }
      flashLight.intensity = f * F.handsLight;
      blastT = Math.max(0, blastT - dt);
      worldLight.intensity = Math.max(f * F.worldLight, (blastT / X.lightTime) * X.light);
    },
    carry(by) {
      prevPos.x += by.x;
      prevPos.z += by.z;
      prevYaw += by.turn;
      flying.shell?.position.add(tmp.set(by.x, 0, by.z));
    },
    widen(degrees) {
      wider = degrees;
    },
    land(hard) {
      landT = hard;
    },
    fire(muzzleWorld) {
      const F = WEAPONS[id].flash;
      const guns = held.get(id)?.guns ?? [];
      const gun = guns[nextGun++ % Math.max(1, guns.length)];
      if (gun) {
        gun.kick = 1;
        if (gun.pump) gun.pump.shotT = 0;
        gun.group.add(muzzle);
        muzzle.position.copy(gun.muzzle);
      }
      flashT = F.time;
      flashMat.color.setRGB(...F.color);
      muzzle.getWorldPosition(muzzleWorld);
      if (blastT <= 0) worldLight.position.copy(muzzleWorld);
    },
    lightBlast(at) {
      blastT = X.lightTime;
      worldLight.position.copy(at);
    },
    dispose() {
      worldLight.removeFromParent();
      flashMat.dispose();
      flashTex.dispose();
      disposeObject(root);
      shells.forEach(disposeObject);
      scene.environment = null; // owned by the world scene
    },
  };
}
