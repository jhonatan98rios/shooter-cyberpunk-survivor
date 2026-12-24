"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { mulberry32 } from "../city/core/math";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createDust, type Dust } from "../city/buildings/dust";
import { blocksOf, createFall, type Block, type Fall } from "../city/buildings/fall";
import { createSmoke, type Smoke } from "../city/fx/smoke";

type Phase = "loading" | "intact" | "collapsing" | "ruins" | "error";

type BlockMeta = {
  id: string;
  role: string;
  dimensions?: number[];
  dimensions_gltf_yup?: number[];
  has_solid_core?: boolean;
};

type BuildingMeta = {
  id: string;
  name: string;
  approx_dimensions: [number, number, number]; // width, depth, height
  files: { intact: string; collapse: string };
  blocks: BlockMeta[];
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
const SMOKE_CARDS = 190; // most at once
const FUSE = 0.55; // s from the click to the swap of the models, while the charges go off
const FALL = { out: 1, spin: 1, grip: 0.88, timeLimit: 12 };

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
    let fall: Fall | null = null;
    let dust: Dust | null = null;
    let smoke: Smoke | null = null;
    let intactRoot: THREE.Object3D | null = null;
    let collapseRoot: THREE.Object3D | null = null;
    let blocks: Block[] = [];
    let lastFrame = performance.now();
    let shakeTime = 0;
    let fuse = 0; // s until the blocks are let go
    let releaseBlocks = () => {};

    const teardownPhysics = () => {
      fall?.dispose();
      fall = null;
    };

    // Puts the meshes where the blocks are.
    const showBlocks = () => {
      for (const b of fall?.blocks ?? []) {
        const obj = collapseRoot?.getObjectByName(b.block.id);
        obj?.position.copy(b.position);
        obj?.quaternion.copy(b.rotation);
      }
    };

    const resetScene = () => {
      if (!intactRoot || !collapseRoot) return;
      teardownPhysics();
      smoke?.clear();
      dust = null;
      collapseRoot.visible = false;
      intactRoot.visible = true;
      if (controls) controls.target.set(-2.5, 18, 2);
      shakeTime = 0;
      fuse = 0;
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

        smoke = createSmoke(scene, { count: SMOKE_CARDS });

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

        blocks = blocksOf(collapseRoot, metaData.blocks.map((b) => b.id));
        const [width, depth, height] = metaData.approx_dimensions;
        const size = { x: width, y: height, z: depth };

        const triggerCollapse = () => {
          if (phaseRef.current !== "intact") return;
          updatePhase("collapsing");
          fuse = FUSE;
          dust = smoke && createDust(smoke, size);
          shakeTime = 2.4;
        };

        releaseBlocks = () => {
          if (!intactRoot || !collapseRoot || fall) return;
          intactRoot.visible = false;
          collapseRoot.visible = true;
          fall = createFall(RAPIER, blocks, FALL);
          showBlocks();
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
            const falling = fall?.blocks ?? [];
            for (const b of falling) {
              minY = Math.min(minY, b.position.y);
              maxY = Math.max(maxY, b.position.y);
              if (b.speed > 0.05) awake++;
            }
            if (!falling.length) {
              minY = 0;
              maxY = 0;
            }
            return {
              phase: phaseRef.current,
              bodies: falling.length,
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

      if (fuse > 0) {
        const before = fuse;
        fuse = Math.max(0, fuse - dt);
        // The last charge goes off a little before the swap, so its smoke is up by then.
        const done = (left: number) => Math.min(1, (FUSE - left) / (FUSE - 0.12));
        dust?.charges(done(before), done(fuse));
        if (fuse === 0) releaseBlocks();
      }

      if (fall && phaseRef.current === "collapsing") {
        fall.update(dt);
        dust?.fall(fall.time(), dt, fall.blocks);
        showBlocks();
        if (fall.done()) {
          // The blocks stay where they are; the physics stops.
          teardownPhysics();
          updatePhase("ruins");
        }
      }

      if (camera) smoke?.update(dt, camera);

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
      teardownPhysics();
      if (controls) controls.dispose();
      smoke?.dispose();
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
