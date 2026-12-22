import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PISTOL } from "../config/weapons";
import { angleDiff, easeInOut, randIn } from "../core/math";
import { glowTexture } from "../core/textures";
import { simplifyMaterials } from "../core/simple-materials";
import { disposeObject } from "../core/three-utils";

// The pistol in the player's hands (fps_hands.glb): its own scene, its pose animation and the muzzle
// flash. The scene is never clipped by walls, never fogged and never shadowed: the renderer draws
// it as a second pass after the world with the depth buffer cleared. The animations are procedural
// (the GLB has no skeleton): recoil, reload dip, walk bob, mouse sway, idle breathing, draw-in.
// All numbers are in config/weapons.ts.

const REST_POS = new THREE.Vector3(...PISTOL.restPos);
const ADS_POS = new THREE.Vector3(...PISTOL.adsPos);

export type Viewmodel = {
  scene: THREE.Scene; // render after the world with the depth cleared
  load: (loader: GLTFLoader, environment: THREE.Texture | null) => Promise<void>;
  setActive: (on: boolean) => void; // turning it on plays the draw-in
  // dip: 0..1 how far down the reload has pulled the pistol. aiming: right button held and allowed.
  update: (dt: number, state: { aiming: boolean; dip: number }) => void;
  fire: (muzzleWorld: THREE.Vector3) => void; // recoil and muzzle flash; writes the muzzle position
  dispose: () => void;
};

export type ViewmodelOptions = {
  simpleMaterials?: boolean; // cheap materials (low and medium quality tiers)
  muzzleLight?: boolean; // a shot lights the city; without it the city has one light less to shade
};

export function createViewmodel(camera: THREE.PerspectiveCamera, world: THREE.Object3D, { simpleMaterials = false, muzzleLight = true }: ViewmodelOptions = {}): Viewmodel {
  const V = PISTOL.view;
  const F = PISTOL.flash;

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
  rig.position.copy(REST_POS);
  root.add(rig);
  const muzzle = new THREE.Object3D();
  rig.add(muzzle);
  scene.add(root);
  scene.visible = false;

  const flashTex = glowTexture();
  const flashMat = new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(...F.color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const flash = new THREE.Sprite(flashMat);
  flash.visible = false;
  muzzle.add(flash);
  const flashLight = new THREE.PointLight(0xffb468, 0, 2.5, 2); // lights the hands
  muzzle.add(flashLight);
  // Light for the city: always present (intensity 0) so the light count never changes, or never.
  const worldLight = new THREE.PointLight(0xffb468, 0, F.worldLightRange, 2);
  if (muzzleLight) world.add(worldLight);

  let modelGroup: THREE.Group | null = null;
  let active = false;
  let aimT = 0; // 0 hip, 1 fully aimed
  let kick = 0;
  let flashT = 0;
  let drawT = 1;
  let bobT = 0;
  let swayX = 0;
  let swayY = 0;
  let clock = 0;
  let prevYaw = 0;
  let prevPitch = 0;
  let speed = 0;
  const prevPos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const base = new THREE.Vector3();

  return {
    scene,
    async load(loader, environment) {
      const gltf = await loader.loadAsync(PISTOL.model);
      modelGroup = gltf.scene;
      if (simpleMaterials) simplifyMaterials(gltf.scene);
      const model = new THREE.Group();
      model.add(gltf.scene);
      model.scale.setScalar(PISTOL.modelScale);
      model.rotation.y = Math.PI; // the GLB points its barrel toward +Z; the camera looks down -Z
      model.traverse((o) => {
        o.frustumCulled = false;
      });
      // pivot on the pistol: grip centre sits at the rig origin
      model.updateMatrixWorld(true);
      let pistol: THREE.Object3D | null = null;
      gltf.scene.traverse((o) => {
        if (/^Pistolius/.test(o.name) && o instanceof THREE.Mesh) pistol = o;
      });
      const box = new THREE.Box3().setFromObject(pistol ?? model);
      const c = box.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -c.y, -c.z);
      muzzle.position.set(0, (box.max.y - box.min.y) * 0.5 + PISTOL.muzzleOffset.y, box.min.z - c.z + PISTOL.muzzleOffset.z);
      rig.add(model);
      scene.environment = environment;
      model.name = "viewmodel";
    },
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
      clock += dt;
      camera.updateMatrixWorld(true);

      // movement speed and look rate drive bob and sway
      const moved = tmp.copy(camera.position).sub(prevPos);
      moved.y = 0;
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

      kick *= Math.exp(-V.kickDecay * dt);
      drawT = Math.min(1, drawT + dt / V.drawTime);
      aimT += ((aiming ? 1 : 0) - aimT) * (1 - Math.exp(-V.aimRate * dt));

      const hip = 1 - aimT * V.aimHipCut; // bob, sway and recoil shrink while aiming
      const kickAim = 1 - aimT * V.aimKickKeep;
      base.lerpVectors(REST_POS, ADS_POS, aimT);
      bobT += dt * (V.bobRate + speed * V.bobRateSpeed);
      const bob = Math.min(speed / V.bobSpeedFull, V.bobSpeedMax) * hip;
      const draw = 1 - easeInOut(drawT);
      const breathe = Math.sin(clock * V.breatheRate) * V.breatheSize;

      rig.position.set(
        base.x + Math.sin(bobT) * V.bobSide * bob - swayX * V.swayMove * hip + dip * V.dipSide,
        base.y + Math.abs(Math.cos(bobT)) * V.bobLift * bob + swayY * V.swayMove * hip + breathe - dip * V.dipDrop - draw * V.drawDrop - kick * V.kickLift * hip,
        base.z + kick * V.kickBack * kickAim,
      );
      rig.rotation.set(
        kick * V.kickPitch * kickAim - dip * V.dipPitch + draw * V.drawPitch + swayY * V.swayPitch * hip,
        swayX * V.swayYaw * hip - dip * V.dipYaw,
        -dip * V.dipRoll + Math.sin(bobT) * V.bobRoll * bob,
      );
      root.matrix.copy(camera.matrixWorld);
      root.matrixWorldNeedsUpdate = true;

      // muzzle flash
      flashT = Math.max(0, flashT - dt);
      const f = flashT / F.time;
      flash.visible = f > 0;
      if (f > 0) {
        flash.scale.setScalar(randIn(F.scale));
        flashMat.rotation = Math.random() * Math.PI;
      }
      flashLight.intensity = f * F.handsLight;
      worldLight.intensity = f * F.worldLight;
    },
    fire(muzzleWorld) {
      kick = 1;
      flashT = F.time;
      muzzle.getWorldPosition(muzzleWorld);
      worldLight.position.copy(muzzleWorld);
    },
    dispose() {
      worldLight.removeFromParent();
      flashMat.dispose();
      flashTex.dispose();
      if (modelGroup) disposeObject(modelGroup);
      scene.environment = null; // owned by the world scene
    },
  };
}
