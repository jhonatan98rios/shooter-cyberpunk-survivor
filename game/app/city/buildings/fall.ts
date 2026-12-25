import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { ConvexHull } from "three/examples/jsm/math/ConvexHull.js";
import { mulberry32 } from "../core/math";

// The physics of a building that comes down: every block of its fractured model becomes a rigid body. It has its own
// small physics world, which is thrown away when the blocks lie still. Shared by /city and the /simulation demo.

export type Rapier = typeof RAPIER;

export type Block = {
  id: string;
  at: THREE.Vector3; // where its centre is in the model
  points: Float32Array; // the corners of its convex hull, around that centre
  half: THREE.Vector3; // half of its size
};

export type FallStyle = {
  out: number; // how hard the blocks are thrown outwards, 1 as in the demo
  spin: number; // the same for how they turn
  grip: number; // friction between the blocks: high, and part of the building may stay up
  room?: number; // share of its size every block gives up to the ones around it, for a building too wide to topple. 0: none
  timeLimit: number; // s: they stop where they are, still or not
};

export type FallingBlock = {
  block: Block;
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  velocity: THREE.Vector3;
  speed: number; // m/s
  lost: number; // m/s it lost in the last step: a hard impact when high
};

export type Fall = {
  blocks: readonly FallingBlock[];
  time: () => number; // s since the blocks were let go
  update: (dt: number) => void;
  done: () => boolean; // they lie still, or the time is over
  dispose: () => void; // the blocks stay readable
};

const STEP = 1 / 60; // s
const MAX_STEPS = 3; // per frame
const SHRINK = 0.995; // so blocks next to each other do not start inside one another

// The blocks of a fractured model: the children of its root, each with its origin at its centre.
export function blocksOf(root: THREE.Object3D, ids: readonly string[]): Block[] {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  return ids.flatMap((id) => {
    const node = root.getObjectByName(id);
    if (!node) {
      console.warn(`[collapse] missing block node: ${id}`);
      return [];
    }
    const at = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    const box = new THREE.Box3();
    const seen = new Map<string, THREE.Vector3>(); // corners are shared by several faces
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const pos = o.geometry.getAttribute("position");
      m.makeTranslation(-at.x, -at.y, -at.z).multiply(o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m));
        seen.set(`${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`, v.clone());
      }
    });
    const half = new THREE.Vector3(Math.max(-box.min.x, box.max.x), Math.max(-box.min.y, box.max.y), Math.max(-box.min.z, box.max.z));
    // Found once here, while loading: the physics engine is much faster with only these.
    const corners = new Set<THREE.Vector3>();
    for (const face of new ConvexHull().setFromPoints([...seen.values()]).faces) {
      let edge = face.edge;
      do {
        corners.add(edge.head().point);
        edge = edge.next;
      } while (edge !== face.edge);
    }
    return [{ id, at, points: new Float32Array([...corners].flatMap((p) => p.toArray())), half }];
  });
}

// place: where the building stands, a turn and a move. solids: what the blocks bump into, besides the ground at `ground`.
export function createFall(R: Rapier, blocks: readonly Block[], style: FallStyle, place = new THREE.Matrix4(), solids: readonly THREE.Box3[] = [], ground = 0): Fall {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  const centre = new THREE.Vector3().setFromMatrixPosition(place);
  const turn = new THREE.Quaternion().setFromRotationMatrix(place);
  const size = SHRINK * (1 - (style.room ?? 0));

  const fixed = (at: THREE.Vector3, half: THREE.Vector3, friction: number) =>
    world.createCollider(R.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(friction).setRestitution(0.02), world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(at.x, at.y, at.z)));
  fixed(new THREE.Vector3(centre.x, ground - 0.5, centre.z), new THREE.Vector3(170, 0.5, 170), 0.95);
  for (const b of solids) fixed(b.getCenter(new THREE.Vector3()), b.getSize(new THREE.Vector3()).multiplyScalar(0.5), 0); // smooth: blocks slide down the walls

  const bodies = blocks.map((block, i) => {
    const position = block.at.clone().applyMatrix4(place);
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z).setRotation(turn).setLinearDamping(0.06).setAngularDamping(0.22).setCanSleep(true),
    );
    const shape = R.ColliderDesc.convexHull(block.points.map((n) => n * size)) ?? R.ColliderDesc.cuboid(Math.max(0.1, block.half.x), Math.max(0.1, block.half.y), Math.max(0.1, block.half.z));
    world.createCollider(shape.setDensity(420).setFriction(style.grip).setRestitution(0.03), body);

    // Outward blast, a pull down and a tumble. Seeded: the same building always comes down the same way.
    const rng = mulberry32(7000 + i * 131);
    const radial = new THREE.Vector3(block.at.x, 0, block.at.z);
    if (radial.lengthSq() < 1e-4) radial.set(Math.sin(i * 1.7), 0, Math.cos(i * 1.7));
    radial.normalize();
    const side = new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5);
    if (side.lengthSq() > 1e-4) side.normalize();
    const blast = 0.9 + rng() * 2.6 + block.at.y * 0.025;
    const down = 0.4 + rng() * 1.8;
    const push = radial.multiplyScalar(blast * 0.75).addScaledVector(side, blast * 0.85);
    push.x += 0.35;
    push.multiplyScalar(style.out).setY(-down).applyQuaternion(turn);
    const tumble = new THREE.Vector3((rng() - 0.5) * (1.4 + rng()), (rng() - 0.5) * 0.9, (rng() - 0.5) * (1.4 + rng())).multiplyScalar(style.spin).applyQuaternion(turn);
    body.setLinvel(push, true);
    body.setAngvel(tumble, true);
    const state: FallingBlock = { block, position, rotation: turn.clone(), velocity: push, speed: 0, lost: 0 };
    return { body, state };
  });

  let owed = 0; // s of physics not played yet
  let time = 0;
  let still = 0; // s without anything moving much
  return {
    blocks: bodies.map((b) => b.state),
    time: () => time,
    update(dt) {
      owed += dt;
      let steps = 0;
      for (; owed >= STEP && steps < MAX_STEPS; steps++) {
        world.step();
        owed -= STEP;
      }
      if (steps === MAX_STEPS) owed = 0;
      time += dt;
      let fastest = 0;
      for (const { body, state } of bodies) {
        state.position.copy(body.translation());
        state.rotation.copy(body.rotation());
        state.velocity.copy(body.linvel());
        const speed = state.velocity.length();
        state.lost = state.speed - speed;
        state.speed = speed;
        const turning = body.angvel();
        fastest = Math.max(fastest, speed + Math.hypot(turning.x, turning.y, turning.z) * 0.35);
      }
      still = time > 1.4 && fastest < 0.45 ? still + dt : 0;
    },
    done: () => (still > 0.65 && time > 2.2) || time > style.timeLimit,
    dispose: () => world.free(),
  };
}
