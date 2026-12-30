import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { G } from '../shaders/globals';
import type { Colliders } from './colliders';
import type { Heightfield } from './heightfield';
import type { Lamp } from './landmarks';
import { vnoise } from './scatter';
import { rockMaterial, type SurfaceSet } from './surfaces';

/** Tunnel and crystal chamber swept into the cliff. The heightfield is ignored while the player is inside. */
export class Cave {
  private curve: THREE.CatmullRomCurve3;
  private samples: { p: THREE.Vector3; r: number }[] = [];
  readonly lamps: Lamp[] = [];

  constructor(scene: THREE.Scene, private hf: Heightfield, surf: SurfaceSet, assets: Assets, colliders: Colliders) {
    const [x, y, z, a] = hf.layout.cave, f = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), s = new THREE.Vector3(-f.z, 0, f.x);
    const at = (l: number, o: number, h = 0) => new THREE.Vector3(x, y + h, z).addScaledVector(f, l).addScaledVector(s, o);
    this.curve = new THREE.CatmullRomCurve3([at(-1.5, 0), at(8, 0), at(20, -3, -0.4), at(32, 2, -0.8), at(45, 6, -1), at(58, 4, -1), at(66, 3, -1)]);
    const N = 88, M = 30, pos: number[] = [], idx: number[] = [], up = new THREE.Vector3(0, 1, 0);
    const width = (t: number) => 3.0 + 0.5 * Math.sin(t * 19) + 8.5 * Math.exp(-(((t - 0.76) / 0.13) ** 2)) - 2.8 * THREE.MathUtils.smoothstep(t, 0.93, 1);
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = this.curve.getPointAt(t), d = this.curve.getTangentAt(t), side = new THREE.Vector3().crossVectors(d, up).normalize(), w = width(t), top = 3.6 + w * 0.42;
      this.samples.push({ p: c, r: w + 1.4 });
      for (let j = 0; j < M; j++) {
        const q = (j / M) * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q);
        const n = vnoise(c.x * 0.5 + cs * 2.3 + 40, c.z * 0.5 + sn * 2.3) + 0.5 * vnoise(c.x * 1.4 + cs * 5, c.z * 1.4 + sn * 5 + 9);
        const k = i === 0 ? 1.06 : 0.80 + 0.38 * n;
        const h = sn > 0 ? sn ** 0.8 * top * k : 0.14 * (n - 0.75) * (i > 1 ? 1 : 0);
        const p = c.clone().addScaledVector(side, Math.sign(cs) * Math.abs(cs) ** 0.75 * w * (sn > 0 ? k : 0.98)).addScaledVector(up, h);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const b = i * M + j, c = i * M + ((j + 1) % M); idx.push(b, b + M, c, c, b + M, c + M); }
    const e = pos.length / 3, last = this.curve.getPointAt(1);
    pos.push(last.x, last.y + 1.2, last.z);
    for (let j = 0; j < M; j++) idx.push(N * M + j, e, N * M + ((j + 1) % M));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, rockMaterial(surf, { moss: 0.12, wet: 0.55, scale: 1.3, side: THREE.DoubleSide, tint: '#a9a79c' }));
    mesh.receiveShadow = true;
    scene.add(mesh);
    colliders.addGeometry([g]);
    colliders.cave = this;
    const heart = this.curve.getPointAt(0.76);
    G.uCave.value.set(heart.x, heart.y + 2, heart.z, 47);

    // crystal clusters
    const prism = new THREE.CylinderGeometry(0.5, 0.62, 1.5, 6, 1).translate(0, 0.75, 0), tip = new THREE.ConeGeometry(0.5, 0.62, 6).translate(0, 1.81, 0);
    const list: THREE.Matrix4[] = [], o = new THREE.Object3D();
    for (let c = 0; c < 17; c++) {
      const t = c < 4 ? 0.26 + c * 0.1 : 0.62 + 0.3 * vnoise(c * 7.7, 3), b = this.curve.getPointAt(t), d = this.curve.getTangentAt(t), side = new THREE.Vector3().crossVectors(d, up), w = width(t), sg = c % 2 ? 1 : -1;
      for (let k = 0; k < 6; k++) {
        const z0 = 0.16 + 0.38 * vnoise(c * 3.1, k * 5.3) * (c < 4 ? 0.6 : 1);
        o.position.copy(b).addScaledVector(side, sg * w * (0.80 + 0.06 * k * 0.3)).addScaledVector(d, (k - 2.5) * 0.36).addScaledVector(up, -0.15);
        o.rotation.set((vnoise(k * 9, c) - 0.5) * 1.1, k, (vnoise(c, k * 4) - 0.5) * 1.1 + sg * 0.25);
        o.scale.set(z0, z0 * (1.3 + 1.8 * vnoise(k, c * 9)), z0); o.updateMatrix(); list.push(o.matrix.clone());
      }
      if (c === 0 || c > 3) this.lamps.push({ p: b.clone().addScaledVector(side, sg * w * 0.62).setY(b.y + 1.3), color: 0x4fe6ff, power: c === 0 ? 14 : 46, always: true });
    }
    for (const geo of [prism, tip]) {
      const m = new THREE.InstancedMesh(geo, assets.materials.glow, list.length);
      list.forEach((v, i) => m.setMatrixAt(i, v));
      scene.add(m);
    }
  }

  contains(p: THREE.Vector3) {
    const [x, y, z] = this.hf.layout.cave;
    if (Math.abs(p.x - x) > 90 || Math.abs(p.z - z) > 90 || p.y > y + 12 || p.y < y - 6) return false;
    for (const s of this.samples) if ((p.x - s.p.x) ** 2 + (p.z - s.p.z) ** 2 < s.r * s.r && p.y < s.p.y + 9) return this.samples.indexOf(s) > 1 || this.hf.height(p.x, p.z) > p.y + 0.6;
    return false;
  }
}
