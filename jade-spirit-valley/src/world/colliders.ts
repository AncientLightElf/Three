import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Cave } from './cave';
import type { Heightfield } from './heightfield';

const CELL = 8;
/** Raised garden: superellipse |x/a|^e + |(z-cz)/b|^e = 1 in local space, walkable up to `edge`, with a pond at `water` */
export interface Terrace { inv: THREE.Matrix4; mat: THREE.Matrix4; a: number; b: number; cz: number; e: number; edge: number; y: number; water: number }
export interface Round { x: number; z: number; y0: number; y1: number; r: number; /** what it is made of */ of?: 'tree' | 'rock' }
export interface Contact { grounded: boolean; normalY: number }

/** Ground, buildings (BVH per site) and round obstacles (trunks, boulders) behind one query surface. */
export class Colliders {
  private sites: { bvh: MeshBVH; box: THREE.Box3 }[] = [];
  private rounds = new Map<number, Round[]>();
  cave?: Cave;
  terrace?: Terrace;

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

  addTrunk(x: number, z: number, y: number, r: number, h: number, of?: Round['of']) {
    const k = this.key(x, z);
    (this.rounds.get(k) ?? this.rounds.set(k, []).get(k)!).push({ x, z, y0: y - 1, y1: y + h, r, of });
  }
  /** the nearest tree or rock ahead */
  within(p: THREE.Vector3, yaw: number, reach: number) {
    let best: Round | undefined, far = reach;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of this.rounds.get(this.key(p.x + a * CELL, p.z + b * CELL)) ?? []) {
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (o.of && d - o.r < far && p.y < o.y1 && p.y + 2 > o.y0 && dx * Math.sin(yaw) + dz * Math.cos(yaw) > d * 0.35) { best = o; far = d - o.r; }
    }
    return best;
  }
  private key = (x: number, z: number) => Math.floor((x + 1200) / CELL) * 1024 + Math.floor((z + 1200) / CELL);

  /** Height of natural ground, or -Infinity while inside the cave tunnel. */
  ground(p: THREE.Vector3) { return this.cave?.contains(p) ? -Infinity : this.hf.height(p.x, p.z); }

  /** Water surface at p, or -Infinity on dry land. */
  water(p: THREE.Vector3) {
    const t = this.terrace;
    return t && Math.abs(p.y - t.y) < 6 && this.rim(t, p) < 1 ? t.water : this.hf.water(p.x, p.z);
  }
  private rim(t: Terrace, p: THREE.Vector3) { _l.copy(p).applyMatrix4(t.inv); return ((Math.abs(_l.x) / t.a) ** t.e + (Math.abs(_l.z - t.cz) / t.b) ** t.e) ** (1 / t.e); }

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
    this.hold(p);
  }

  /** Keep walkers from stepping off the terrace. */
  private hold(p: THREE.Vector3) {
    const t = this.terrace;
    if (!t || p.y < t.y - 3 || p.y > t.y + 14) return;
    const r = this.rim(t, p);
    if (r < t.edge || r > t.edge + 0.12) return;
    const y = p.y;
    _l.x *= t.edge / r; _l.z = t.cz + ((_l.z - t.cz) * t.edge) / r; p.copy(_l.applyMatrix4(t.mat)).y = y;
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
const _box = new THREE.Box3(), _seg = new THREE.Line3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _tmp = new THREE.Vector3(), _ray = new THREE.Ray(), _n = new THREE.Vector3(), _l = new THREE.Vector3();
