import * as THREE from 'three';
import type { Heightfield } from './heightfield';
import { vnoise } from './scatter';
import { rockMaterial, type SurfaceSet } from './surfaces';

const fbm = (x: number, z: number) => { let a = 0.5, s = 0; for (let i = 0; i < 5; i++) { s += a * (1 - Math.abs(vnoise(x, z) * 2 - 1)); x = x * 2.07 + 9; z = z * 2.07 + 5; a *= 0.5; } return s; };

/** The continent beyond the playable tile: low-detail ranges that start exactly at the map border heights. */
export function backdrop(scene: THREE.Scene, hf: Heightfield, surf: SurfaceSet) {
  const H = hf.half - 2, rings = 34, per = 512, pos: number[] = [], idx: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const e = (r / rings) ** 2 * 5200;
    for (let i = 0; i <= per; i++) {
      const t = (i / per) * 4, s = Math.floor(t) % 4, u = (t - Math.floor(t)) * 2 - 1;
      const [bx, bz] = [[u, -1], [1, u], [-u, 1], [-1, -u]][s], x = bx * (H + e), z = bz * (H + e), cx = bx * H, cz = bz * H, edge = hf.height(cx, cz);
      const k = THREE.MathUtils.smoothstep(e, 0, 420), wild = 60 + 620 * fbm(x * 0.0009, z * 0.0009) ** 2.2;
      const shore = THREE.MathUtils.smoothstep(edge, 0.5, 9);
      pos.push(x, edge * (1 - k) + (wild * shore - 26 * (1 - shore)) * k - (r === 0 ? 0.4 : 0), z);
    }
  }
  for (let r = 0; r < rings; r++) for (let i = 0; i < per; i++) { const a = r * (per + 1) + i; idx.push(a, a + 1, a + per + 1, a + 1, a + per + 2, a + per + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.getAttribute('normal');
  if (n.getY(per * 4) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, rockMaterial(surf, { moss: 1, scale: 0.35, tint: '#6d8b84', side: THREE.DoubleSide }));
  m.frustumCulled = false;
  scene.add(m);
}
