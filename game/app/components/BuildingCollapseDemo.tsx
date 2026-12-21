"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { mulberry32 } from "../city/core/math";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { RigidBody, World } from "@dimforge/rapier3d-compat";

type Phase = "loading" | "intact" | "collapsing" | "ruins" | "error";

type BlockMeta = {
  id: string;
  role: string;
  dimensions?: number[];
  dimensions_gltf_yup?: number[];
  has_solid_core?: boolean;
};

type ColliderMeta = {
  block: string;
  shape: string;
  fallback_box_half_extents_gltf_yup?: number[];
};

type BuildingMeta = {
  id: string;
  name: string;
  approx_dimensions?: number[];
  files: { intact: string; collapse: string };
  blocks: BlockMeta[];
  colliders: { items: ColliderMeta[] };
};

type BlockBody = {
  id: string;
  object: THREE.Object3D;
  body: RigidBody;
};

type RestTransform = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
};

type DebugApi = {
  ready: boolean;
  trigger: () => void;
  reset: () => void;
  getStats: () => {
    phase: Phase;
    bodies: number;
    minY: number;
    maxY: number;
    awake: number;
  };
};

const ASSET_BASE = "/buildings/commercial_01";

function makeDustTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.35, "rgba(220,220,235,0.45)");
    g.addColorStop(1, "rgba(180,180,210,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function addCityBackdrop(scene: THREE.Scene) {
  const rng = mulberry32(1987);
  const city = new THREE.Group();
  city.name = "CyberpunkBackdrop";

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0a0e1c,
    roughness: 0.82,
    metalness: 0.45,
    emissive: 0x050817,
    emissiveIntensity: 0.7,
  });
  const magentaMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6 });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x22e6ff });

  for (let i = 0; i < 34; i++) {
    const angle = (i / 34) * Math.PI * 2 + rng() * 0.25;
    const radius = 98 + rng() * 72;
    const w = 8 + rng() * 14;
    const d = 8 + rng() * 14;
    const h = 18 + rng() * 54;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkMat);
    tower.position.set(x, h / 2, z);
    tower.rotation.y = rng() * Math.PI;
    city.add(tower);

    const stripMat = rng() > 0.5 ? magentaMat : cyanMat;
    const stripCount = 1 + Math.floor(rng() * 2);
    for (let s = 0; s < stripCount; s++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, h * (0.3 + rng() * 0.4), 0.28),
        stripMat,
      );
      strip.position.set(
        x + (rng() - 0.5) * w * 0.7,
        h * (0.35 + rng() * 0.35),
        z + d / 2 + 0.25,
      );
      strip.rotation.y = tower.rotation.y;
      city.add(strip);
    }

    if (rng() > 0.55) {
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.4, 0.3, d * 0.4),
        stripMat,
      );
      beacon.position.set(x, h + 0.4, z);
      beacon.rotation.y = tower.rotation.y;
      city.add(beacon);
    }
  }

  const roads = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x2de2ff,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(24, 24.22, 96), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  roads.add(ring);
  const ring2 = new THREE.Mesh(
    new THREE.RingGeometry(32, 32.16, 96),
    new THREE.MeshBasicMaterial({
      color: 0xff2bd6,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    }),
  );
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.y = 0.025;
  roads.add(ring2);
  city.add(roads);

  scene.add(city);
}

export default function BuildingCollapseDemo() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<{ trigger: () => void; reset: () => void } | null>(
    null,
  );
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [metaInfo, setMetaInfo] = useState<{
    name: string;
    blocks: number;
    cores: number;
  } | null>(null);
  const phaseRef = useRef<Phase>("loading");

  const updatePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let raf = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let controls: OrbitControls | null = null;
    let world: World | null = null;
    let dustPoints: THREE.Points | null = null;
    let dustGeometry: THREE.BufferGeometry | null = null;
    let dustMaterial: THREE.PointsMaterial | null = null;
    let dustTexture: THREE.Texture | null = null;
    let dustPositions: Float32Array | null = null;
    let dustVelocities: Float32Array | null = null;
    let dustLives: Float32Array | null = null;
    let dustMaxLives: Float32Array | null = null;
    let intactRoot: THREE.Object3D | null = null;
    let collapseRoot: THREE.Object3D | null = null;
    let meta: BuildingMeta | null = null;
    let blockBodies: BlockBody[] = [];
    let restTransforms = new Map<string, RestTransform>();
    const fixedStep = 1 / 60;
    let accumulator = 0;
    let lastFrame = performance.now();
    let collapseElapsed = 0;
    let settleTimer = 0;
    let shakeTime = 0;
    let dustActive = false;
    let dustOpacity = 0;

    const setDustActive = (active: boolean) => {
      dustActive = active;
      if (dustPoints) dustPoints.visible = active;
      if (active) {
        dustOpacity = 0;
        if (dustMaterial) dustMaterial.opacity = 0;
      }
    };

    const spawnDust = () => {
      if (!dustPositions || !dustVelocities || !dustLives || !dustMaxLives)
        return;
      const rng = mulberry32(99173);
      const count = dustLives.length;
      for (let i = 0; i < count; i++) {
        const angle = rng() * Math.PI * 2;
        const radius = Math.pow(rng(), 0.6) * 13;
        const heightBias = Math.pow(rng(), 1.7);
        const x = Math.cos(angle) * radius * 0.82;
        const z = Math.sin(angle) * radius * 0.65;
        const y = 0.4 + heightBias * 32;
        dustPositions[i * 3] = x;
        dustPositions[i * 3 + 1] = y;
        dustPositions[i * 3 + 2] = z;

        const out = 1.5 + rng() * 5.5;
        const up = 0.5 + rng() * 3.8;
        dustVelocities[i * 3] = Math.cos(angle) * out + (rng() - 0.5) * 2;
        dustVelocities[i * 3 + 1] = up + heightBias * 2.2;
        dustVelocities[i * 3 + 2] = Math.sin(angle) * out * 0.8 + (rng() - 0.5) * 2;

        const life = 2.2 + rng() * 4.2;
        dustLives[i] = life;
        dustMaxLives[i] = life;
      }
      if (dustGeometry) {
        const attr = dustGeometry.attributes.position as THREE.BufferAttribute;
        attr.needsUpdate = true;
      }
      setDustActive(true);
    };

    const updateDust = (dt: number) => {
      if (
        !dustActive ||
        !dustPositions ||
        !dustVelocities ||
        !dustLives ||
        !dustMaxLives ||
        !dustGeometry ||
        !dustMaterial
      )
        return;
      let alive = 0;
      for (let i = 0; i < dustLives.length; i++) {
        if (dustLives[i] <= 0) continue;
        dustLives[i] -= dt;
        if (dustLives[i] <= 0) continue;
        alive++;
        const i3 = i * 3;
        dustVelocities[i3] *= 1 - dt * 0.55;
        dustVelocities[i3 + 2] *= 1 - dt * 0.55;
        dustVelocities[i3 + 1] += dt * 0.35;
        dustPositions[i3] += dustVelocities[i3] * dt;
        dustPositions[i3 + 1] += dustVelocities[i3 + 1] * dt;
        dustPositions[i3 + 2] += dustVelocities[i3 + 2] * dt;
      }
      const attr = dustGeometry.attributes.position as THREE.BufferAttribute;
      attr.needsUpdate = true;
      dustOpacity = Math.min(0.36, dustOpacity + dt * 1.4);
      dustMaterial.opacity = dustOpacity;
      if (alive === 0) {
        setDustActive(false);
      }
    };

    const resetDust = () => {
      setDustActive(false);
      if (dustLives) dustLives.fill(0);
      if (dustMaterial) dustMaterial.opacity = 0;
      if (dustGeometry) {
        const attr = dustGeometry.attributes.position as THREE.BufferAttribute;
        attr.needsUpdate = true;
      }
    };

    const teardownPhysics = () => {
      blockBodies = [];
      if (world) {
        try {
          world.free();
        } catch {
          // ignore free errors after context loss
        }
        world = null;
      }
    };

    const resetScene = () => {
      if (!intactRoot || !collapseRoot) return;
      teardownPhysics();
      resetDust();
      for (const [id, rest] of restTransforms) {
        const obj = collapseRoot.getObjectByName(id);
        if (!obj) continue;
        obj.position.copy(rest.position);
        obj.quaternion.copy(rest.quaternion);
        obj.updateMatrixWorld(true);
      }
      collapseRoot.visible = false;
      intactRoot.visible = true;
      if (controls) controls.target.set(-2.5, 18, 2);
      collapseElapsed = 0;
      settleTimer = 0;
      accumulator = 0;
      shakeTime = 0;
      updatePhase("intact");
    };

    actionsRef.current = {
      trigger: () => {
        // replaced after assets + rapier are ready
      },
      reset: () => resetScene(),
    };

    const init = async () => {
      try {
        setErrorMsg("");
        updatePhase("loading");

        // --- Renderer / scene / camera ---
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x05060c);
        scene.fog = new THREE.FogExp2(0x05060c, 0.0052);

        camera = new THREE.PerspectiveCamera(
          48,
          container.clientWidth / Math.max(1, container.clientHeight),
          0.5,
          600,
        );
        camera.position.set(46, 27, 58);
        camera.lookAt(-2.5, 18, 2);

        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.22;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container.appendChild(renderer.domElement);

        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(-2.5, 18, 2);
        controls.enableDamping = true;
        controls.dampingFactor = 0.07;
        controls.minDistance = 10;
        controls.maxDistance = 150;
        controls.maxPolarAngle = Math.PI * 0.495;
        controls.update();

        // --- Lighting ---
        const hemi = new THREE.HemisphereLight(0x7fd7ff, 0x1a0b2e, 1.25);
        scene.add(hemi);

        const key = new THREE.DirectionalLight(0xfff2e2, 2.7);
        key.position.set(28, 56, 34);
        key.castShadow = true;
        key.shadow.mapSize.set(2048, 2048);
        key.shadow.camera.near = 1;
        key.shadow.camera.far = 180;
        key.shadow.camera.left = -55;
        key.shadow.camera.right = 55;
        key.shadow.camera.top = 75;
        key.shadow.camera.bottom = -20;
        key.shadow.bias = -0.0004;
        scene.add(key);

        const magentaRim = new THREE.PointLight(0xff2bd6, 650, 120, 2);
        magentaRim.position.set(-24, 15, -22);
        scene.add(magentaRim);

        const cyanRim = new THREE.PointLight(0x22e6ff, 520, 120, 2);
        cyanRim.position.set(25, 24, 20);
        scene.add(cyanRim);

        const fill = new THREE.DirectionalLight(0x9fc8ff, 1.5);
        fill.position.set(-32, 26, 22);
        scene.add(fill);

        const cameraFill = new THREE.DirectionalLight(0x88bbff, 1.6);
        cameraFill.position.set(20, 18, 62);
        scene.add(cameraFill);

        const amber = new THREE.PointLight(0xff9a3c, 260, 90, 2);
        amber.position.set(8, 6, 18);
        scene.add(amber);

        // --- Ground ---
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(320, 320),
          new THREE.MeshStandardMaterial({
            color: 0x090b12,
            roughness: 0.82,
            metalness: 0.42,
          }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);

        const grid = new THREE.GridHelper(240, 120, 0x4c2b86, 0x16324a);
        grid.position.y = 0.015;
        const gridMat = grid.material as THREE.Material;
        gridMat.transparent = true;
        gridMat.opacity = 0.42;
        scene.add(grid);

        addCityBackdrop(scene);

        // --- Dust particles ---
        const dustCount = 900;
        dustPositions = new Float32Array(dustCount * 3);
        dustVelocities = new Float32Array(dustCount * 3);
        dustLives = new Float32Array(dustCount);
        dustMaxLives = new Float32Array(dustCount);
        dustGeometry = new THREE.BufferGeometry();
        dustGeometry.setAttribute(
          "position",
          new THREE.BufferAttribute(dustPositions, 3),
        );
        dustTexture = makeDustTexture();
        dustMaterial = new THREE.PointsMaterial({
          map: dustTexture,
          size: 1.45,
          sizeAttenuation: true,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          color: 0xc6c0d2,
        });
        dustPoints = new THREE.Points(dustGeometry, dustMaterial);
        dustPoints.visible = false;
        dustPoints.frustumCulled = false;
        scene.add(dustPoints);

        // --- Load assets + physics module in parallel ---
        const loader = new GLTFLoader();
        const metaPromise = fetch(`${ASSET_BASE}/metadata.json`).then((r) => {
          if (!r.ok) throw new Error(`metadata.json: HTTP ${r.status}`);
          return r.json() as Promise<BuildingMeta>;
        });
        const rapierPromise = import("@dimforge/rapier3d-compat").then(
          async (mod) => {
            const RAPIER = mod.default;
            await RAPIER.init();
            return RAPIER;
          },
        );

        const [metaData, intactGltf, collapseGltf, RAPIER] = await Promise.all([
          metaPromise,
          loader.loadAsync(`${ASSET_BASE}/intact.glb`),
          loader.loadAsync(`${ASSET_BASE}/collapse.glb`),
          rapierPromise,
        ]);

        if (disposed) {
          teardownPhysics();
          return;
        }

        meta = metaData;
        setMetaInfo({
          name: metaData.name,
          blocks: metaData.blocks.length,
          cores: metaData.blocks.filter((b) => b.has_solid_core).length,
        });

        intactRoot = intactGltf.scene;
        intactRoot.name = "IntactRoot";
        scene.add(intactRoot);
        intactRoot.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });

        collapseRoot = collapseGltf.scene;
        collapseRoot.name = "CollapseRoot";
        collapseRoot.visible = false;
        scene.add(collapseRoot);
        collapseRoot.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        collapseGltf.scene.updateMatrixWorld(true);

        restTransforms = new Map();
        for (const block of meta.blocks) {
          const obj = collapseRoot.getObjectByName(block.id);
          if (!obj) {
            console.warn(`[collapse] missing block node: ${block.id}`);
            continue;
          }
          restTransforms.set(block.id, {
            position: obj.position.clone(),
            quaternion: obj.quaternion.clone(),
          });
        }

        const colliderByBlock = new Map<string, ColliderMeta>();
        for (const item of meta.colliders.items) {
          colliderByBlock.set(item.block, item);
        }

        const triggerCollapse = () => {
          if (!meta || !intactRoot || !collapseRoot || world) return;
          if (phaseRef.current !== "intact") return;

          updatePhase("collapsing");
          intactRoot.visible = false;
          collapseRoot.visible = true;
          collapseRoot.updateMatrixWorld(true);

          // Restore blocks to their authored intact transforms before spawning bodies.
          for (const [id, rest] of restTransforms) {
            const obj = collapseRoot.getObjectByName(id);
            if (!obj) continue;
            obj.position.copy(rest.position);
            obj.quaternion.copy(rest.quaternion);
            obj.updateMatrixWorld(true);
          }

          world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
          world.timestep = fixedStep;
          collapseElapsed = 0;
          settleTimer = 0;
          accumulator = 0;

          // Static ground collider shared by all blocks.
          const groundBody = world.createRigidBody(
            RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
          );
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(170, 0.5, 170)
              .setFriction(0.95)
              .setRestitution(0.02),
            groundBody,
          );

          blockBodies = [];
          let idx = 0;
          const tmpV = new THREE.Vector3();
          const tmpMat = new THREE.Matrix4();
          const invRoot = new THREE.Matrix4();

          for (const block of meta.blocks) {
            const obj = collapseRoot.getObjectByName(block.id);
            if (!obj) continue;

            obj.updateWorldMatrix(true, true);
            const worldPos = new THREE.Vector3();
            const worldQuat = new THREE.Quaternion();
            obj.getWorldPosition(worldPos);
            obj.getWorldQuaternion(worldQuat);

            // Collect vertices in block-local space for an exact convex hull.
            const pts: number[] = [];
            invRoot.copy(obj.matrixWorld).invert();
            obj.traverse((child) => {
              const mesh = child as THREE.Mesh;
              if (!mesh.isMesh || !mesh.geometry) return;
              const posAttr = mesh.geometry.getAttribute("position");
              if (!posAttr) return;
              tmpMat.multiplyMatrices(invRoot, mesh.matrixWorld);
              const stride = Math.max(1, Math.floor(posAttr.count / 3500));
              for (let i = 0; i < posAttr.count; i += stride) {
                tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(tmpMat);
                // Slightly shrink the hull so adjacent Voronoi cells don't start overlapped.
                pts.push(tmpV.x * 0.995, tmpV.y * 0.995, tmpV.z * 0.995);
              }
            });

            const rbDesc = RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(worldPos.x, worldPos.y, worldPos.z)
              .setRotation({
                x: worldQuat.x,
                y: worldQuat.y,
                z: worldQuat.z,
                w: worldQuat.w,
              })
              .setLinearDamping(0.06)
              .setAngularDamping(0.22)
              .setCanSleep(true);
            const body = world.createRigidBody(rbDesc);

            let colDesc =
              pts.length >= 12
                ? RAPIER.ColliderDesc.convexHull(new Float32Array(pts))
                : null;
            if (!colDesc) {
              const half =
                colliderByBlock.get(block.id)
                  ?.fallback_box_half_extents_gltf_yup ?? [1.5, 1.5, 1.5];
              colDesc = RAPIER.ColliderDesc.cuboid(
                Math.max(0.1, half[0]),
                Math.max(0.1, half[1]),
                Math.max(0.1, half[2]),
              );
            }
            colDesc
              .setDensity(420)
              .setFriction(0.88)
              .setRestitution(0.03);
            world.createCollider(colDesc, body);

            // Initial demolition impulses: outward blast + downward pull + tumble.
            // Using deterministic rng so every run collapses the same way.
            const rng = mulberry32(7000 + idx * 131);
            const radial = new THREE.Vector3(worldPos.x, 0, worldPos.z);
            if (radial.lengthSq() < 1e-4) {
              radial.set(Math.sin(idx * 1.7), 0, Math.cos(idx * 1.7));
            }
            radial.normalize();
            const side = new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5);
            if (side.lengthSq() > 1e-4) side.normalize();
            const blastSpeed = 0.9 + rng() * 2.6 + worldPos.y * 0.025;
            const downSpeed = 0.4 + rng() * 1.8;
            const vx =
              radial.x * blastSpeed * 0.75 + side.x * blastSpeed * 0.85 + 0.35;
            const vz = radial.z * blastSpeed * 0.75 + side.z * blastSpeed * 0.85;
            const vy = -downSpeed;
            body.setLinvel({ x: vx, y: vy, z: vz }, true);
            body.setAngvel(
              {
                x: (rng() - 0.5) * (1.4 + rng()),
                y: (rng() - 0.5) * 0.9,
                z: (rng() - 0.5) * (1.4 + rng()),
              },
              true,
            );

            blockBodies.push({ id: block.id, object: obj, body });
            idx++;
          }

          spawnDust();
          shakeTime = 2.4;
        };

        actionsRef.current = {
          trigger: () => triggerCollapse(),
          reset: () => resetScene(),
        };

        (window as unknown as { __collapseDemo?: DebugApi }).__collapseDemo = {
          ready: true,
          trigger: () => actionsRef.current?.trigger(),
          reset: () => actionsRef.current?.reset(),
          getStats: () => {
            let minY = Infinity;
            let maxY = -Infinity;
            let awake = 0;
            for (const b of blockBodies) {
              const t = b.body.translation();
              minY = Math.min(minY, t.y);
              maxY = Math.max(maxY, t.y);
              if (!b.body.isSleeping()) awake++;
            }
            if (!blockBodies.length) {
              minY = 0;
              maxY = 0;
            }
            return {
              phase: phaseRef.current,
              bodies: blockBodies.length,
              minY,
              maxY,
              awake,
            };
          },
        };

        updatePhase("intact");
      } catch (err) {
        if (disposed) return;
        console.error("[collapse] init failed", err);
        const message = err instanceof Error ? err.message : String(err);
        setErrorMsg(message);
        updatePhase("error");
        (
          window as unknown as { __collapseDemo?: DebugApi }
        ).__collapseDemo = {
          ready: false,
          trigger: () => {},
          reset: () => {},
          getStats: () => ({
            phase: "error",
            bodies: 0,
            minY: 0,
            maxY: 0,
            awake: 0,
          }),
        };
      }
    };

    const onResize = () => {
      if (!renderer || !camera) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const animate = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(animate);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;

      if (controls) {
        if (phaseRef.current === "ruins") {
          controls.target.lerp(
            new THREE.Vector3(-2.5, 11, 2),
            1 - Math.exp(-dt * 1.6),
          );
        }
        controls.update();
      }

      if (scene && shakeTime > 0) {
        shakeTime = Math.max(0, shakeTime - dt);
        const amp = 0.35 * Math.pow(shakeTime / 2.4, 2);
        scene.position.set(
          Math.sin(now * 0.045) * amp,
          Math.sin(now * 0.06 + 1.3) * amp * 0.7,
          Math.cos(now * 0.052) * amp,
        );
      } else if (scene) {
        scene.position.set(0, 0, 0);
      }

      if (world && phaseRef.current === "collapsing") {
        accumulator += dt;
        let steps = 0;
        while (accumulator >= fixedStep && steps < 3) {
          world.step();
          accumulator -= fixedStep;
          steps++;
        }
        if (steps === 3) accumulator = 0;

        collapseElapsed += dt;

        let maxSpeed = 0;
        for (const b of blockBodies) {
          const t = b.body.translation();
          const r = b.body.rotation();
          b.object.position.set(t.x, t.y, t.z);
          b.object.quaternion.set(r.x, r.y, r.z, r.w);
          const lv = b.body.linvel();
          const av = b.body.angvel();
          const speed =
            Math.hypot(lv.x, lv.y, lv.z) + Math.hypot(av.x, av.y, av.z) * 0.35;
          if (speed > maxSpeed) maxSpeed = speed;
        }

        if (collapseElapsed > 1.4 && maxSpeed < 0.45) {
          settleTimer += dt;
        } else {
          settleTimer = 0;
        }

        if (
          (settleTimer > 0.65 && collapseElapsed > 2.2) ||
          collapseElapsed > 12
        ) {
          // Let final transforms stay where they are; stop stepping physics.
          teardownPhysics();
          updatePhase("ruins");
        }
      }

      updateDust(dt);

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    };

    raf = requestAnimationFrame(animate);
    void init();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      const dbg = (window as unknown as { __collapseDemo?: DebugApi })
        .__collapseDemo;
      if (dbg) delete (window as unknown as { __collapseDemo?: DebugApi }).__collapseDemo;
      actionsRef.current = null;
      setDustActive(false);
      teardownPhysics();
      if (controls) controls.dispose();
      if (dustGeometry) dustGeometry.dispose();
      if (dustMaterial) dustMaterial.dispose();
      if (dustTexture) dustTexture.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentElement === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, [updatePhase]);

  const mainLabel =
    phase === "loading"
      ? "LOADING ASSETS..."
      : phase === "intact"
        ? "DEMOLISH BUILDING"
        : phase === "collapsing"
          ? "COLLAPSING..."
          : phase === "ruins"
            ? "REBUILD"
            : "LOAD ERROR";

  const statusLabel =
    phase === "intact"
      ? "INTACT"
      : phase === "collapsing"
        ? "COLLAPSING"
        : phase === "ruins"
          ? "RUINS"
          : phase === "loading"
            ? "LOADING"
            : "ERROR";

  const statusColor =
    phase === "intact"
      ? "text-cyan-300 border-cyan-400/50 bg-cyan-500/10"
      : phase === "collapsing"
        ? "text-fuchsia-300 border-fuchsia-400/60 bg-fuchsia-500/15"
        : phase === "ruins"
          ? "text-amber-300 border-amber-400/50 bg-amber-500/10"
          : "text-zinc-300 border-zinc-500/40 bg-zinc-500/10";

  const onMainClick = () => {
    if (phase === "intact") {
      actionsRef.current?.trigger();
    } else if (phase === "ruins") {
      actionsRef.current?.reset();
    } else if (phase === "collapsing") {
      actionsRef.current?.reset();
    }
  };

  const mainDisabled = phase === "loading" || phase === "error";

  return (
    <div className="relative w-screen h-dvh overflow-hidden bg-[#05060c] text-white select-none">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Subtle vignette / scanlines */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, rgba(0,0,0,0) 38%, rgba(0,0,0,0.55) 100%)",
        }}
      />

      {/* Top-left HUD */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 max-w-[min(92vw,400px)] sm:left-6 sm:top-6">
        <div className="rounded-xl border border-cyan-400/25 bg-black/60 px-4 py-3 backdrop-blur-md shadow-[0_0_32px_rgba(34,230,255,0.12)]">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.28em] text-cyan-300/80">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#ff2bd6]" />
            Cyberpunk Psycho Survivor
          </div>
          <h1 className="mt-1 font-mono text-lg font-bold uppercase tracking-[0.06em] text-white sm:text-xl">
            Commercial 01 <span className="text-fuchsia-400">{"// Demolition"}</span>
          </h1>
          <p className="mt-1 font-mono text-[11px] leading-relaxed text-zinc-400">
            {metaInfo
              ? `${metaInfo.name} • ${metaInfo.blocks} Voronoi blocks • ${metaInfo.cores} solid cores • Rapier 3D`
              : "Loading fractured building and physics..."}
          </p>
        </div>
      </div>

      {/* Top-right status */}
      <div className="pointer-events-none absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-xs font-bold uppercase tracking-[0.22em] backdrop-blur-md ${statusColor}`}
        >
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              phase === "collapsing"
                ? "animate-pulse bg-fuchsia-400 shadow-[0_0_10px_#ff2bd6]"
                : phase === "intact"
                  ? "bg-cyan-300 shadow-[0_0_10px_#22e6ff]"
                  : phase === "ruins"
                    ? "bg-amber-300"
                    : "bg-zinc-400"
            }`}
          />
          {statusLabel}
        </div>
        <div className="pointer-events-auto mt-2 text-right">
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              actionsRef.current?.reset();
            }}
            className={`font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 underline decoration-zinc-600 underline-offset-4 transition hover:text-cyan-300 ${
              phase === "intact" || phase === "loading" ? "pointer-events-none opacity-30" : ""
            }`}
          >
            ↺ reset scene
          </a>
        </div>
      </div>

      {/* Bottom control panel */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 px-4 pb-6 sm:pb-8">
        {phase === "error" && (
          <div className="pointer-events-auto max-w-[92vw] rounded-lg border border-red-500/50 bg-red-950/80 px-4 py-2 font-mono text-xs text-red-200">
            Failed to load: {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={onMainClick}
          disabled={mainDisabled}
          data-testid="collapse-button"
          className={[
            "pointer-events-auto relative overflow-hidden rounded-xl border px-8 py-4 font-mono text-sm font-black uppercase tracking-[0.18em] transition-all duration-200 sm:px-12 sm:text-base",
            "disabled:cursor-not-allowed disabled:opacity-50",
            phase === "intact"
              ? "border-fuchsia-400/80 bg-gradient-to-r from-fuchsia-600/90 via-rose-600/90 to-orange-500/90 text-white shadow-[0_0_36px_rgba(255,43,214,0.45)] hover:scale-[1.03] hover:shadow-[0_0_52px_rgba(255,43,214,0.7)] active:scale-[0.98]"
              : phase === "collapsing"
                ? "border-fuchsia-400/50 bg-fuchsia-950/70 text-fuchsia-200 shadow-[0_0_36px_rgba(255,43,214,0.35)]"
                : phase === "ruins"
                  ? "border-cyan-400/70 bg-gradient-to-r from-cyan-600/85 via-sky-600/85 to-blue-600/85 text-white shadow-[0_0_32px_rgba(34,230,255,0.4)] hover:scale-[1.03] active:scale-[0.98]"
                  : "border-zinc-600 bg-zinc-900/80 text-zinc-300",
          ].join(" ")}
        >
          {phase === "intact" && (
            <span className="mr-2 inline-block">💥</span>
          )}
          {phase === "ruins" && (
            <span className="mr-2 inline-block">↺</span>
          )}
          {phase === "collapsing" && (
            <span className="mr-2 inline-block animate-spin">◌</span>
          )}
          {mainLabel}
          {phase === "intact" && (
            <span className="absolute inset-0 -translate-x-full animate-[shine_2.8s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          )}
        </button>

        <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-500">
          {phase === "intact"
            ? "Click to start the physical collapse"
            : phase === "collapsing"
              ? "Rigid blocks • gravity • convex collisions"
              : phase === "ruins"
                ? "Debris settled on the ground"
                : ""}
        </div>
      </div>
    </div>
  );
}
