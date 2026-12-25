import * as THREE from "three";
import { EXPLOSION_FX as FX } from "../config/explosions";
import { blastAt, type Blast, type BlastHit } from "../core/blast";
import type { HitResult, HitWorld } from "../core/hits";
import { glowTexture } from "../core/textures";
import type { WarmItem } from "../core/three-utils";

// Every explosion goes through here, whatever blew up: it hurts the creatures and cars around and the player,
// and shows the glow. The kinds are in config/explosions.ts.

export type Explosion = Blast & {
  player: Omit<Blast, "radius">; // what it does to the player instead
  onlyPlayer?: boolean; // creatures and cars around feel nothing (the car he drives does)
};

// The player is not in the hit world (his own bullets would find him).
export type BlastPlayer = {
  chest: (out: THREE.Vector3) => THREE.Vector3;
  blast: (hit: BlastHit, onlyPlayer: boolean) => void; // one went off near him
};

export type Explosions = {
  // at: where the damage is measured from. glow: where the light is seen. normal: the way the sparks fly.
  // struck: what it flew into
  explode: (at: THREE.Vector3, kind: Explosion, glow?: THREE.Vector3, normal?: THREE.Vector3, struck?: THREE.Object3D) => void;
  update: (dt: number) => void;
  prewarm: () => WarmItem[];
  dispose: () => void;
};

type Opts = {
  world: THREE.Object3D;
  hits: HitWorld;
  player: BlastPlayer;
  onBlast: (glow: THREE.Vector3, normal: THREE.Vector3, results: HitResult[]) => void; // light, sound, sparks, hit marker
};

const UP = new THREE.Vector3(0, 1, 0);

export function createExplosions({ world, hits, player, onBlast }: Opts): Explosions {
  const map = glowTexture();
  const glowMat = () => new THREE.SpriteMaterial({ map, color: new THREE.Color(...FX.color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const glows = Array.from({ length: FX.count }, () => {
    const sprite = new THREE.Sprite(glowMat());
    sprite.visible = false;
    world.add(sprite);
    return { sprite, t: 0, radius: 1 };
  });
  let next = 0;
  const chest = new THREE.Vector3();

  return {
    explode(at, kind, glow = at, normal = UP, struck) {
      const g = glows[next++ % glows.length];
      g.t = FX.time;
      g.radius = kind.radius;
      g.sprite.position.copy(glow);
      onBlast(g.sprite.position, normal, kind.onlyPlayer ? [] : hits.blast(at, kind, struck));
      const hit = blastAt(at, player.chest(chest), { ...kind, ...kind.player });
      if (hit) player.blast(hit, !!kind.onlyPlayer);
    },
    update(dt) {
      for (const g of glows) {
        if (g.t <= 0) continue;
        g.t -= dt;
        const k = Math.max(0, g.t / FX.time); // 1 at the start, 0 at the end
        g.sprite.visible = k > 0;
        g.sprite.scale.setScalar(g.radius * (2 - 1.4 * k * k));
        g.sprite.material.opacity = k;
      }
    },
    prewarm: () => {
      const m = glowMat();
      return [{ object: new THREE.Sprite(m), release: () => m.dispose() }];
    },
    dispose() {
      glows.forEach((g) => {
        g.sprite.removeFromParent();
        g.sprite.material.dispose();
      });
      map.dispose();
    },
  };
}
