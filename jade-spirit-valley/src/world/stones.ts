import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Quality } from '../core/quality';
import type { Colliders } from './colliders';
import type { Heightfield } from './heightfield';
import type { Landmarks } from './landmarks';
import { rockMaterial, type SurfaceSet } from './surfaces';

const h = (n: number) => { const v = Math.sin(n * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); };

/** Boulders in rivers, along shores and on slopes, bushes and ferns. */
export async function stones(scene: THREE.Scene, hf: Heightfield, a: Assets, surf: SurfaceSet, leaf: THREE.Material, c: Colliders, marks: Landmarks, q: Quality) {
  const geo = await Promise.all(['a', 'b', 'c', 'a_low', 'b_low', 'c_low'].map(async (k) => (await a.parts(`models/nature/rock_${k}`)).get('rock')!)), mat = rockMaterial(surf, { moss: 0.5, scale: 1.5, tint: '#b9b6aa' });
  const lists: THREE.Matrix4[][][] = [], o = new THREE.Object3D(), T = 128, tiles = 16;
  const put = (x: number, z: number, s: number, i: number, sink = 0.35) => {
    if (marks.blocked(x, z) || hf.maskAt(x, z, 0) > 0.25 || hf.farmAt(x, z, 0) + hf.farmAt(x, z, 1) > 0.05) return;
    const y = hf.height(x, z), n = hf.normal(x, z);
    o.position.set(x, y + s * (0.45 - sink * 1.6), z); o.quaternion.setFromUnitVectors(_y, n.lerp(_y, 0.5).normalize()); o.rotateY(h(i * 3) * 6.28); o.scale.set(s, s * (0.75 + 0.5 * h(i + 0.3)), s * (0.8 + 0.4 * h(i + 0.7))); o.updateMatrix();
    const t = Math.min(tiles - 1, Math.floor((x + 1024) / T)) + Math.min(tiles - 1, Math.floor((z + 1024) / T)) * tiles, k = (i % 3) + (s < 0.85 ? 3 : 0);
    ((lists[t] ??= [[], [], [], [], [], []])[k]).push(o.matrix.clone());
    if (s > 0.55) c.addTrunk(x, z, y - s, s * 0.85, s * 1.9);
  };
  let id = 0;
  for (const ch of hf.layout.channels) for (let i = 1; i < ch.z.length; i++) for (let k = 0; k < 4; k++) {
    id++;
    const side = h(id) > 0.5 ? 1 : -1, near = h(id + 0.5) ** 2, x = ch.x[i] + side * (ch.w[i] * (0.65 + near * 1.6)), z = ch.z[i] + (h(id + 0.2) - 0.5) * 9;
    put(x, z, 0.25 + 1.5 * h(id + 0.8) ** 3 + (hf.layout.fallsZ.some((f) => Math.abs(z - f - 7) < 9) ? 0.9 : 0), id);
  }
  for (const [cx, cz, rx, rz] of hf.layout.lakes) for (let i = 0; i < rx * 1.7; i++) { id++; const t = h(id) * 6.283; for (let r = 0.6; r < 1.5; r += 0.012) { const x = cx + Math.cos(t) * rx * r, z = cz + Math.sin(t) * rz * r; if (hf.height(x, z) > hf.layout.lakes[0][4] - 0.5) { put(x + h(id + 0.1) * 2, z, 0.3 + 2.1 * h(id + 0.6) ** 3, id); break; } } }
  for (let i = 0; i < 5200 * q.scatterDensity; i++) { id++; const x = (h(id) - 0.5) * 2000, z = (h(id + 0.4) - 0.5) * 2000, s = hf.slope(x, z), y = hf.height(x, z); if (y < -3 || (y < 4 && h(id + 0.9) > 0.35) || s > 1.6 || (s < 0.35 && h(id + 0.9) > 0.22)) continue; put(x, z, 0.35 + 2.6 * h(id + 0.6) ** 4, id); }
  const near: { m: THREE.InstancedMesh; x: number; z: number; r: number }[] = [];
  lists.forEach((t, id) => t?.forEach((l, k) => { if (!l.length) return; const m = new THREE.InstancedMesh(geo[k], mat, l.length); l.forEach((v, i) => m.setMatrixAt(i, v)); m.castShadow = k < 3; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); near.push({ m, x: (id % tiles) * T - 960, z: Math.floor(id / tiles) * T - 960, r: (k < 3 ? 520 : 170) * (0.4 + 0.6 * q.lod) }); }));

  // understory
  const [bush, fern] = await Promise.all(['bush', 'fern'].map(async (k) => (await a.parts(`models/nature/${k}`)).get('leaf')!));
  const under: THREE.Matrix4[][][] = [];
  for (let i = 0; i < 30000 * q.scatterDensity; i++) {
    id++; const x = (h(id) - 0.5) * 2000, z = (h(id + 0.4) - 0.5) * 2000, f = hf.maskAt(x, z, 2);
    if (f < 0.12 || h(id + 0.1) > f + 0.25 || hf.height(x, z) < 4 || hf.slope(x, z) > 1.1 || marks.blocked(x, z)) continue;
    const k = h(id + 0.7) > 0.45 ? 1 : 0, s = 0.7 + 0.9 * h(id + 0.3); o.position.set(x, hf.height(x, z) - 0.05, z); o.rotation.set(0, h(id + 0.2) * 6.28, 0); o.scale.setScalar(s); o.updateMatrix();
    ((under[Math.floor((x + 1024) / 128) + Math.floor((z + 1024) / 128) * 16] ??= [[], []])[k]).push(o.matrix.clone());
  }
  under.forEach((t, i) => t?.forEach((l, k) => { if (!l.length) return; const m = new THREE.InstancedMesh(k ? fern : bush, leaf, l.length); l.forEach((v, j) => m.setMatrixAt(j, v)); m.receiveShadow = true; m.castShadow = k === 0; m.computeBoundingSphere(); scene.add(m); near.push({ m, x: (i % 16) * 128 - 960, z: Math.floor(i / 16) * 128 - 960, r: 130 * q.lod + 90 }); }));

  return (cam: THREE.Vector3) => {
    for (const t of near) t.m.visible = Math.hypot(t.x - cam.x, t.z - cam.z) < t.r;
  };
}
const _y = new THREE.Vector3(0, 1, 0);
