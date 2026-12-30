import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Cave } from './cave';
import type { Heightfield } from './heightfield';

const CELL = 8;
interface Round { x: number; z: number; y0: number; y1: number; r: number }
export interface Contact { grounded: boolean; normalY: number }

/** Ground, buildings (BVH per site) and round obstacles (trunks, boulders) behind one query surface. */
export class Colliders {
  private sites: { bvh: MeshBVH; box: THREE.Box3 }[] = [];
  private rounds = new Map<number, Round[]>();
  cave?: Cave;

  constructor(readonly hf: Heightfield) {}

  addGeometry(geos: THREE.BufferGeometry[]) {
    const list = geos.map((g) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array as Float32Array);
    const pos = new Float32Array(list.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of list) { pos.set(a, o); o += a.length; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const bvh = new MeshBVH(g);
    this.sites.push({ bvh, box: bvh.getBoundingBox(new THREE.Box3()) });
  }

  addTrunk(x: number, z: number, y: number, r: number, h: number) {
    const k = this.key(x, z);
    (this.rounds.get(k) ?? this.rounds.set(k, []).get(k)!).push({ x, z, y0: y - 1, y1: y + h, r });
  }
  private key = (x: number, z: number) => Math.floor((x + 1200) / CELL) * 1024 + Math.floor((z + 1200) / CELL);

  /** Height of natural ground, or -Infinity while inside the cave tunnel. */
  ground(p: THREE.Vector3) { return this.cave?.contains(p) ? -Infinity : this.hf.height(p.x, p.z); }

  /** Push an upright capsule (feet at p) out of everything solid. */
  resolve(p: THREE.Vector3, radius: number, height: number, out: Contact) {
    for (const s of this.sites) {
      _box.min.set(p.x - radius, p.y, p.z - radius); _box.max.set(p.x + radius, p.y + height, p.z + radius);
      if (!s.box.intersectsBox(_box)) continue;
      _seg.start.set(p.x, p.y + radius, p.z); _seg.end.set(p.x, p.y + height - radius, p.z);
      _tmp.copy(_seg.start);
      s.bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(_box),
        intersectsTriangle: (t) => {
          const d = t.closestPointToSegment(_seg, _a, _b);
          if (d >= radius) return false;
          _d.subVectors(_b, _a);
          if (d < 1e-6) t.getNormal(_d); else _d.divideScalar(d);
          if (_d.y > 0.2 && _d.y <= 0.55) {
            // stair edge: lift over it instead of being pushed back
            const ny = Math.abs(t.getNormal(_n).y);
            if (ny < 0.15 || ny > 0.7) { _d.set(0, Math.min(0.09 / (radius - d), 1 / _d.y), 0); out.grounded = true; out.normalY = 1; }
          }
          _seg.start.addScaledVector(_d, radius - d); _seg.end.addScaledVector(_d, radius - d);
          _box.min.addScaledVector(_d, radius - d); _box.max.addScaledVector(_d, radius - d);
          if (_d.y > 0.55) { out.grounded = true; out.normalY = Math.max(out.normalY, _d.y); }
          return false;
        },
      });
      p.add(_tmp.subVectors(_seg.start, _tmp));
    }
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of this.rounds.get(this.key(p.x + a * CELL, p.z + b * CELL)) ?? []) {
          if (p.y > o.y1 || p.y + height < o.y0) continue;
          const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), r = o.r + radius;
          if (d >= r || d < 1e-5) continue;
          p.x = o.x + (dx / d) * r; p.z = o.z + (dz / d) * r;
        }
  }

  /** Distance along a ray before something solid blocks the camera. */
  sight(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    let best = max;
    _ray.set(from, dir);
    for (const s of this.sites) {
      if (!s.box.containsPoint(from) && !_ray.intersectsBox(s.box)) continue;
      const hit = s.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (hit && hit.distance < best) best = hit.distance;
    }
    for (let t = 0.4; t < best; t += 0.35) {
      _tmp.copy(from).addScaledVector(dir, t);
      if (this.ground(_tmp) + 0.25 > _tmp.y) { best = t; break; }
    }
    return best;
  }
}
const _box = new THREE.Box3(), _seg = new THREE.Line3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _tmp = new THREE.Vector3(), _ray = new THREE.Ray(), _n = new THREE.Vector3();
