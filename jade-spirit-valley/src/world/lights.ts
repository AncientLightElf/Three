import * as THREE from 'three';
import { G } from '../shaders/globals';
import type { Lamp } from './landmarks';

/** A fixed pool of point lights handed to the nearest lamps, so shader programs never change. */
export class LampPool {
  private pool: { l: THREE.PointLight; src?: Lamp; k: number }[];
  private t = 0;

  constructor(scene: THREE.Scene, private lamps: Lamp[], n: number) {
    this.pool = Array.from({ length: n }, () => { const l = new THREE.PointLight(0xffffff, 0, 26, 1.8); scene.add(l); return { l, k: 0 }; });
  }

  update(dt: number, time: number, p: THREE.Vector3) {
    if ((this.t -= dt) < 0) {
      this.t = 0.35;
      const night = G.uNight.value > 0.05;
      const best = this.lamps.filter((o) => o.always || night).map((o) => ({ o, d: o.p.distanceToSquared(p) / (1 + o.power * 0.02) })).filter((e) => e.d < 4900).sort((a, b) => a.d - b.d).slice(0, this.pool.length).map((e) => e.o);
      for (const s of this.pool) if (s.src && !best.includes(s.src)) s.k = -Math.abs(s.k);
      for (const o of best) if (!this.pool.some((s) => s.src === o && s.k >= 0)) { const f = this.pool.find((s) => !s.src || s.k <= 0); if (f) { f.src = o; f.k = 0.001; f.l.position.copy(o.p); f.l.color.set(o.color); } }
    }
    for (const s of this.pool) {
      if (!s.src) { s.l.intensity = 0; continue; }
      s.k = s.k < 0 ? Math.min(0, s.k + dt * 3) : Math.min(1, s.k + dt * 2);
      const flick = 1 + 0.06 * Math.sin(time * 9 + s.src.p.x) + 0.04 * Math.sin(time * 23 + s.src.p.z);
      s.l.intensity = s.src.power * Math.abs(s.k) * flick * (s.src.always ? 1 : THREE.MathUtils.smoothstep(G.uNight.value, 0.05, 0.6));
      if (s.k === 0) s.src = undefined;
    }
  }
}
