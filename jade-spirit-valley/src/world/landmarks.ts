import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Assets } from '../core/assets';
import type { Colliders } from './colliders';
import { elvenCity } from './elven';
import type { Heightfield } from './heightfield';

export interface Lamp { p: THREE.Vector3; color: number; power: number; always?: boolean }
const SOFT = new Set(['paper', 'cloth', 'canvas', 'gold', 'iron', 'glow', 'glow_warm', 'banner', 'stained', 'roof', 'roofRed', 'thatch']);
const DIR = 'models/architecture';

/** Collects building instances and merges them into one mesh per material. */
export class Site {
  private geo = new Map<string, THREE.BufferGeometry[]>();
  private solid: THREE.BufferGeometry[] = [];
  constructor(private a: Assets) {}

  async put(name: string, x: number, y: number, z: number, yaw = 0, scale = 1, solid = true, swap: Record<string, string> = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(_up, yaw), new THREE.Vector3().setScalar(scale));
    for (const [src, g] of await this.a.parts(`${DIR}/${name}`)) {
      const mat = swap[src] ?? src;
      g.applyMatrix4(m);
      (this.geo.get(mat) ?? this.geo.set(mat, []).get(mat)!).push(g);
      if (solid && (!SOFT.has(mat) || (name === 'ship' && mat === 'cloth'))) this.solid.push(g);
    }
  }
  raw(mat: string, g: THREE.BufferGeometry, solid = true) { (this.geo.get(mat) ?? this.geo.set(mat, []).get(mat)!).push(g); if (solid) this.solid.push(g); }

  /** `parts` receives chunk meshes that switch to a simplified index in the distance */
  build(scene: THREE.Object3D, colliders?: Colliders, parts?: Part[]) {
    for (const [mat, list] of this.geo) {
      const cells = new Map<string, THREE.BufferGeometry[]>();
      for (const g of list) {
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        g.computeBoundingBox();
        const c = g.boundingBox!.getCenter(new THREE.Vector3()), id = parts ? `${Math.floor(c.x / CHUNK)},${Math.floor(c.z / CHUNK)}` : '';
        (cells.get(id) ?? cells.set(id, []).get(id)!).push(g);
      }
      for (const geos of cells.values()) {
        const g = mergeGeometries(geos), mesh = new THREE.Mesh(g, this.a.materials[mat]);
        mesh.castShadow = !mat.startsWith('glow') && mat !== 'stained'; mesh.receiveShadow = true;
        scene.add(mesh);
        g.computeBoundingSphere();
        parts?.push({ mesh, near: g, far: coarse(g), c: g.boundingSphere!.center, r: g.boundingSphere!.radius, fine: FINE.has(mat) });
      }
    }
    if (colliders && this.solid.length) colliders.addGeometry(this.solid);
  }
}

const CHUNK = 64;
/** trim that is sub-pixel from afar */
const FINE = new Set(['gold', 'iron', 'cloth']);
interface Part { mesh: THREE.Mesh; near: THREE.BufferGeometry; far?: THREE.BufferGeometry; c: THREE.Vector3; r: number; fine: boolean }

/** same vertices, about a sixth of the triangles */
function coarse(g: THREE.BufferGeometry) {
  const index = g.index?.array, pos = g.getAttribute('position').array as Float32Array;
  if (!index || index.length < 1800) return;
  const src = new Uint32Array(index), target = Math.floor(index.length / 18) * 3;
  let [out] = MeshoptSimplifier.simplify(src, pos, 3, target, 0.012);
  if (out.length > index.length * 0.45) [out] = MeshoptSimplifier.simplifySloppy(src, pos, 3, null, target, 0.02);
  if (!out.length || out.length > index.length * 0.8) return;
  const f = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) f.setAttribute(k, g.getAttribute(k));
  f.setIndex(new THREE.BufferAttribute(out, 1)); f.boundingSphere = g.boundingSphere;
  return f;
}

export class Landmarks {
  readonly lamps: Lamp[] = [];
  private parts: Part[] = [];
  /** leaf clumps of the World Tree, thinned out from afar */
  crown?: { m: THREE.InstancedMesh; full: number };
  /** x, z, radius where vegetation must not grow */
  readonly clear: [number, number, number][] = [];
  /** chimney tops */
  readonly smoke: THREE.Vector3[] = [];
  readonly boats: { o: THREE.Object3D; path?: { cx: number; cz: number; rx: number; rz: number; w: number }; base: THREE.Vector3; yaw: number; ph: number }[] = [];

  constructor(private scene: THREE.Scene, private hf: Heightfield, private a: Assets, private c: Colliders, private leaf: THREE.Material) {}

  async build() {
    await MeshoptSimplifier.ready;
    await Promise.all([this.pavilion(), this.village(), this.medieval(), this.harbour(), this.country(), this.portals(), this.cove(), elvenCity(this.scene, this.hf, this.a, this, this.leaf, () => new Site(this.a), (s) => s.build(this.scene, this.c, this.parts))]);
  }

  private lamp(x: number, y: number, z: number, power = 18, color = 0xffa04a) { this.lamps.push({ p: new THREE.Vector3(x, y, z), color, power }); }

  private async pavilion() {
    const s = new Site(this.a), [x, y, z] = this.hf.layout.pavilion;
    await s.put('pavilion', x, y - 0.05, z, 0.25);
    for (const [dx, dz] of [[-4, 9], [5, 9]]) { await s.put('lanternpost', x + dx, this.hf.height(x + dx, z + dz), z + dz, dx < 0 ? 0.6 : -0.6); this.lamp(x + dx, y + 2.7, z + dz); }
    this.lamp(x, y + 3.8, z, 40); this.clear.push([x, z, 10.5]);
    const [sx, sy, sz] = this.hf.layout.summit;
    await s.put('lanternpost', sx - 3, sy, sz - 2, 0.8); this.lamp(sx - 3, sy + 2.7, sz - 2); this.clear.push([sx, sz, 12]);
    s.build(this.scene, this.c, this.parts);
  }

  /** tea house, steps and lantern beside the cove */
  private async cove() {
    const s = new Site(this.a), { hf } = this, [x, y, z] = hf.layout.tea;
    await s.put('pavilion', x, y - 0.03, z, -Math.PI / 2 + 0.25, 0.62); this.lamp(x, y + 2.4, z, 30); this.clear.push([x, z, 7]);
    const [sx, sz] = hf.layout.spawn; for (const d of [0, 7, 14]) this.clear.push([sx - 1 - d * 0.1, sz + 6 - d, 6.5]);
    await s.put('lanternpost', x - 7, hf.height(x - 7, z + 5), z + 5, 1.2); this.lamp(x - 7, hf.height(x - 7, z + 5) + 2.7, z + 5);
    s.build(this.scene, this.c, this.parts);
  }

  private async village() {
    const s = new Site(this.a), { hf } = this, [cx, cz, r, , gate] = hf.layout.village, y = (x: number, z: number) => hf.height(x, z), jobs: Promise<void>[] = [];
    const polar = (a: number, d: number) => [cx + Math.cos(a) * d, cz + Math.sin(a) * d] as const, face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
    const n = Math.round((2 * Math.PI * r) / 2.98);
    for (let i = 0; i < n; i++) {
      const a = gate + ((i + 0.5) / n) * Math.PI * 2, d = Math.abs(((a - gate + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (d * r < 5.6) continue;
      const [x, z] = polar(a, r);
      jobs.push(s.put('fence', x, y(x, z), z, Math.PI / 2 - a));
    }
    const [gx, gz] = polar(gate, r);
    jobs.push(s.put('gate', gx, y(gx, gz), gz, Math.PI / 2 - gate));
    for (const a of [gate + 0.27, gate - 0.27, gate + 2.5, gate - 2.4]) { const [x, z] = polar(a, r - 5); jobs.push(s.put('tower', x, y(x, z), z, face(x, z, cx, cz))); this.lamp(x, y(x, z) + 11, z, 30); this.clear.push([x, z, 5]); }
    const kinds = ['house_b', 'house_a', 'house_a', 'house_b', 'house_a', 'barn', 'house_a', 'house_b'];
    kinds.forEach((k, i) => {
      const a = gate + 0.62 + (i / (kinds.length - 1)) * (Math.PI * 2 - 1.24), d = i % 2 ? 26.5 : 28, [x, z] = polar(a, d), h = y(x, z), yaw = face(x, z, cx, cz);
      jobs.push(s.put(k, x, h, z, yaw)); this.clear.push([x, z, 8]);
      this.lamp(x + Math.sin(yaw) * 5.4, h + 2.6, z + Math.cos(yaw) * 5.4);
    });
    jobs.push(s.put('well', cx + 3.5, y(cx + 3.5, cz + 2), cz + 2, 0.4));
    for (const [a, d] of [[gate, 38], [gate, 22], [gate + 1.6, 13], [gate - 1.6, 13], [gate + 3.1, 14]]) { const [x, z] = polar(a, d), ox = d > 20 ? 3.4 : 0; jobs.push(s.put('lanternpost', x, y(x, z + ox), z + ox, face(x, z, cx, cz))); this.lamp(x, y(x, z) + 2.7, z + ox); }
    this.clear.push([cx, cz, 16]);
    await Promise.all(jobs);
    s.build(this.scene, this.c, this.parts);
  }

  private async medieval() {
    const s = new Site(this.a), { hf } = this, [cx, cz, r] = hf.layout.medieval, y = (x: number, z: number) => hf.height(x, z), jobs: Promise<void>[] = [];
    const face = (x: number, z: number) => Math.atan2(cx - x, cz - z);
    const n = Math.round((2 * Math.PI * r) / 5.9), gates = [0, Math.PI, Math.PI / 2];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (gates.some((g) => Math.abs(((a - g + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * r < 8.6)) continue;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      jobs.push(s.put('wall', x, y(x, z), z, Math.PI / 2 - a));
    }
    for (const g of gates) { const x = cx + Math.cos(g) * r, z = cz + Math.sin(g) * r; jobs.push(s.put('gatehouse', x, y(x, z), z, Math.PI / 2 - g)); this.lamp(cx + Math.cos(g) * (r + 4), y(x, z) + 5, cz + Math.sin(g) * (r + 4), 30); this.clear.push([x, z, 12]); }
    jobs.push(s.put('fountain', cx, y(cx, cz), cz)); this.lamp(cx, y(cx, cz) + 4.6, cz, 22, 0x58e8ff);
    // guild on the square, wizard tower on the northern ring
    const gx = cx - 30, gz = cz - 25; jobs.push(s.put('guild', gx, y(gx, gz), gz, face(gx, gz))); this.clear.push([gx, gz, 17]); this.lamp(gx + 9, y(gx, gz) + 4.5, gz + 8, 34); this.smoke.push(new THREE.Vector3(gx - 4, y(gx, gz) + 21.6, gz - 4));
    const wx = cx + 34, wz = cz - 33; jobs.push(s.put('wizard_tower', wx, y(wx, wz), wz, face(wx, wz))); this.clear.push([wx, wz, 15]); this.lamp(wx - 9, y(wx, wz) + 5, wz + 9, 34, 0x9a7bff); this.lamp(wx, y(wx, wz) + 131, wz, 200, 0x6ad8ff);
    this.towerTop.set(wx, y(wx, wz) + 131, wz);
    const spots: [string, number, number][] = [['med_c', 0.5, 34], ['med_a', 0.95, 35], ['med_b', 1.32, 36], ['med_a', 1.82, 36], ['med_c', 2.25, 35], ['med_a', 2.7, 35]];
    for (let i = 0; i < 17; i++) spots.push([['med_a', 'med_b', 'med_c', 'med_a'][i % 4], 0.22 + i * 0.355, 71]);
    for (const [k, a, d] of spots) {
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.abs(z - cz) < 7.5 || Math.abs(x - cx) < 7.5 || Math.hypot(x - gx, z - gz) < 20 || Math.hypot(x - wx, z - wz) < 19 || hf.layout.portals.some((p) => Math.hypot(p[1] - x, p[3] - z) < 11)) continue;
      const yaw = face(x, z), h = y(x, z);
      jobs.push(s.put(k, x, h, z, yaw)); this.clear.push([x, z, 7.5]); this.lamp(x + Math.sin(yaw) * 5.2, h + 2.6, z + Math.cos(yaw) * 5.2, 12);
      if (a > 0.9) this.smoke.push(new THREE.Vector3(x, h + (k === 'med_c' ? 14.5 : k === 'med_a' ? 11.3 : 8), z));
    }
    for (let i = 0; i < 7; i++) { const a = 0.35 + i * 0.42, x = cx + Math.cos(a) * 15.5, z = cz + Math.sin(a) * 15.5; if (Math.abs(x - cx) > 4) jobs.push(s.put('stall', x, y(x, z), z, face(x, z))); }
    for (const [dx, dz, w] of [[-20, -10, 1], [22, 12, 2], [48, -8, 0], [-50, 12, 3]]) jobs.push(s.put('cargo', cx + dx, y(cx + dx, cz + dz), cz + dz, w));
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.39, x = cx + Math.cos(a) * 22, z = cz + Math.sin(a) * 22; jobs.push(s.put('lanternpost', x, y(x, z), z, face(x, z))); this.lamp(x, y(x, z) + 2.7, z); }
    this.clear.push([cx, cz, 24]);
    await Promise.all(jobs);
    s.build(this.scene, this.c, this.parts);
  }
  readonly towerTop = new THREE.Vector3();

  private async harbour() {
    const s = new Site(this.a), { hf } = this, [cx, cz, , hd, top] = hf.layout.town, quay = cz + hd, jobs: Promise<void>[] = [], y = (x: number, z: number) => hf.height(x, z);
    // stone quay edge
    const block = (x: number, z: number, w: number, d: number) => { const g = new THREE.BoxGeometry(w, 9, d), uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d), uv.getY(i) * (i > 7 && i < 16 ? Math.min(w, d) : 9)); s.raw('stone', g.translate(x, top - 4.42, z)); };
    block(cx - 47, quay, 67, 2.6); block(cx + 47, quay, 67, 2.6); block(cx, quay - 41, 30, 2.6); block(cx - 14.6, quay - 20, 2.6, 41); block(cx + 14.6, quay - 20, 2.6, 41);
    for (const dx of [-52, 46]) for (let i = 0; i < 5; i++) jobs.push(s.put('dock', cx + dx, 1.75, quay + 5 + i * 10));
    for (let i = 0; i < 3; i++) jobs.push(s.put('dock', cx + 46 - 7 - i * 10, 1.75, quay + 48, Math.PI / 2));
    const row: [string, number, number, number][] = [['med_c', -62, -30, 0], ['house_b', -44, -31, 0], ['med_a', -27, -31, 0], ['med_c', 27, -32, 0], ['house_b', 45, -31, 0], ['med_a', 62, -31, 0], ['house_a', -66, 6, Math.PI / 2], ['med_b', 68, -8, -Math.PI / 2], ['barn', 67, 14, -Math.PI / 2], ['med_a', -34, 6, Math.PI], ['house_a', 34, 4, Math.PI],
      ['med_a', -14, -36, 0], ['med_b', 12, -38, 0], ['med_b', -56, -6, Math.PI / 2], ['med_a', 54, -8, Math.PI], ['barn', -58, 24, Math.PI / 2], ['med_b', 34, 24, Math.PI], ['house_b', -34, 24, Math.PI], ['med_c', 52, 14, Math.PI], ['med_a', -78, -14, Math.PI / 2], ['med_b', -80, -38, 0.4], ['med_a', 82, -34, -0.3]];
    for (const [k, dx, dz, w] of row) { const x = cx + dx, z = cz + dz; if (hf.layout.portals.some((p) => Math.hypot(p[1] - x, p[3] - z) < 13)) continue; jobs.push(s.put(k, x, y(x, z), z, w)); this.clear.push([x, z, 8]); this.lamp(x + Math.sin(w) * 5, top + 2.6, z + Math.cos(w) * 5, 12); if (k[0] === 'm') this.smoke.push(new THREE.Vector3(x, top + (k === 'med_c' ? 14.5 : 11), z)); }
    for (const [dx, dz, w] of [[-52, 40, 0.4], [-30, 42, 2], [28, 41, 1], [44, 42, 3], [60, 38, 0], [-8, -8, 1.2]]) jobs.push(s.put('cargo', cx + dx, y(cx + dx, cz + dz), cz + dz, w));
    for (const [dx, dz] of [[-18, -10], [18, -10], [0, -14]]) jobs.push(s.put('stall', cx + dx, y(cx + dx, cz + dz), cz + dz, 0));
    for (const dx of [-70, -42, -20, 20, 38, 70]) { jobs.push(s.put('lanternpost', cx + dx, y(cx + dx, quay - 5), quay - 5, 0)); this.lamp(cx + dx, top + 2.7, quay - 4.4); }
    this.clear.push([cx, cz, 70]);
    await Promise.all(jobs);
    s.build(this.scene, this.c, this.parts);
    // moored and sailing vessels
    await Promise.all([
      this.boat('ship', cx + 56.5, 1.6, quay + 24, 0), this.boat('fishing_boat', cx - 57, 0.35, quay + 12, 0.05), this.boat('fishing_boat', cx - 57, 0.35, quay + 26, Math.PI), this.boat('fishing_boat', cx - 47, 0.35, quay + 34, 0.1),
      this.boat('fishing_boat', cx - 5, 0.35, quay - 16, 0.1), this.boat('rowboat', cx + 7, 0.2, quay - 25, 2.9), this.boat('rowboat', cx + 40.5, 0.2, quay + 12, 0.1), this.boat('fishing_boat', cx + 26, 0.35, quay + 43, 1.57),
      this.boat('fishing_boat', 0, 0.35, 0, 0, { cx: 470, cz: 965, rx: 90, rz: 42, w: 0.016 }), this.boat('fishing_boat', 0, 0.35, 0, 0, { cx: 760, cz: 560, rx: 62, rz: 58, w: -0.02 }), this.boat('fishing_boat', 0, 0.35, 0, 0, { cx: 120, cz: 1010, rx: 130, rz: 24, w: 0.013 }),
      this.boat('ship', 0, 1.6, 0, 0, { cx: 1000, cz: 1000, rx: 210, rz: 190, w: 0.011 }),
    ]);
    const [lx, lz, lrx] = hf.layout.lakes[0];
    await this.boat('rowboat', lx + lrx * 0.5, hf.layout.lakes[0][4] + 0.2, lz + 40, 1.2);
  }

  private async boat(name: string, x: number, y: number, z: number, yaw: number, path?: { cx: number; cz: number; rx: number; rz: number; w: number }) {
    const s = new Site(this.a), o = new THREE.Group();
    await s.put(name, 0, 0, 0);
    s.build(o);
    if (!path && name === 'ship') { const c = new Site(this.a); await c.put(name, x, y, z, yaw); c.build(new THREE.Group(), this.c); }
    o.position.set(x, y, z); o.rotation.y = yaw;
    this.scene.add(o);
    this.boats.push({ o, path, base: new THREE.Vector3(x, y, z), yaw, ph: this.boats.length * 1.7 });
  }

  private async country() {
    const s = new Site(this.a), { hf } = this, L = hf.layout, jobs: Promise<void>[] = [];
    for (const [x, z, h, lv] of L.bridges.filter((b, i, l) => l.findIndex((o) => Math.hypot(o[0] - b[0], o[1] - b[1]) < 20) === i && !(b[1] < -80 && b[0] < 120))) {
      const e = 12.6, y = Math.max(lv + 1, (hf.height(x + Math.sin(h) * e, z + Math.cos(h) * e) + hf.height(x - Math.sin(h) * e, z - Math.cos(h) * e)) / 2);
      jobs.push(s.put('bridge', x, y, z, h)); this.clear.push([x, z, 14]);
    }
    for (const [cx, cz, hw, hd] of L.farms) { const x = cx + (cx < 0 ? hw + 9 : -hw - 6), z = cz - hd * 0.45; jobs.push(s.put('barn', x, hf.height(x, z), z, cx < 0 ? -Math.PI / 2 : Math.PI / 2)); this.clear.push([x, z, 8]); }
    // jetty on the big lake, straight out from the shore
    const [lx, lz, , , ly] = L.lakes[0];
    let d = 40; const dir = [Math.cos(0.5), Math.sin(0.5)];
    while (d < 260 && hf.height(lx + dir[0] * d, lz + dir[1] * d) < ly + 0.35) d += 1;
    jobs.push(s.put('pier', lx + dir[0] * d, ly + 0.55, lz + dir[1] * d, Math.atan2(-dir[0], -dir[1]) + Math.PI));
    // road lanterns
    for (const road of [L.paths[3], L.paths[7]]) for (let i = 10; i < road.x.length; i += 9) {
      const x = road.x[i], z = road.z[i], tx = road.x[i] - road.x[i - 1], tz = road.z[i] - road.z[i - 1], l = Math.hypot(tx, tz) || 1, px = x - (tz / l) * 3, pz = z + (tx / l) * 3;
      if (hf.water(px, pz) > -99 || hf.farmAt(px, pz, 0) > 0.1 || Math.hypot(px - L.village[0], pz - L.village[1]) < 50) continue;
      jobs.push(s.put('lanternpost', px, hf.height(px, pz) - 0.05, pz, Math.atan2(x - px, z - pz))); this.lamp(px, hf.height(px, pz) + 2.7, pz);
    }
    const [mx, my, mz, ma] = L.cave;
    const lxp = mx - Math.sin(ma) * 4.6 - Math.cos(ma) * 2, lzp = mz + Math.cos(ma) * 4.6 - Math.sin(ma) * 2;
    jobs.push(s.put('lanternpost', lxp, hf.height(lxp, lzp), lzp, 1)); this.lamp(lxp, my + 2.7, lzp); this.clear.push([mx, mz, 9]);
    await Promise.all(jobs);
    s.build(this.scene, this.c, this.parts);
  }

  private async portals() {
    const s = new Site(this.a);
    await Promise.all(this.hf.layout.portals.map(async ([, x, y, z]) => { this.clear.push([x, z, 9]); this.lamps.push({ p: new THREE.Vector3(x, y + 3.2, z + 1.2), color: 0x4fdcff, power: 40, always: true }); await s.put('portal', x, y - 0.1, z); }));
    s.build(this.scene, this.c, this.parts);
  }

  blocked = (x: number, z: number) => this.clear.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r);

  update(time: number, cam: THREE.Vector3, lod: number) {
    if (this.crown) this.crown.m.count = this.crown.full * (Math.hypot(cam.x, cam.z + 338) > 330 ? 0.5 : 1);
    for (const p of this.parts) {
      const d = Math.max(0, p.c.distanceTo(cam) - p.r);
      p.mesh.visible = !p.fine || d < 190 * lod;
      if (p.far) p.mesh.geometry = d > 62 * lod ? p.far : p.near;
    }
    for (const b of this.boats) {
      const { o, path } = b;
      if (path) {
        const a = time * path.w + b.ph, dx = -Math.sin(a) * path.rx * Math.sign(path.w), dz = Math.cos(a) * path.rz * Math.sign(path.w);
        o.position.set(path.cx + Math.cos(a) * path.rx, b.base.y, path.cz + Math.sin(a) * path.rz);
        o.rotation.y = Math.atan2(dx, dz);
      }
      o.position.y = b.base.y + Math.sin(time * 0.9 + b.ph) * 0.13;
      o.rotation.x = Math.sin(time * 0.7 + b.ph) * 0.018; o.rotation.z = Math.sin(time * 0.83 + b.ph * 2) * 0.028;
    }
  }
}
const _up = new THREE.Vector3(0, 1, 0);
