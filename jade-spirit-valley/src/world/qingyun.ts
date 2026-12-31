import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets } from '../core/assets';
import { WATER_LAYER, type Pipeline } from '../core/pipeline';
import type { Quality } from '../core/quality';
import { FOG_GLSL, G, NOISE_GLSL, patch } from '../shaders/globals';
import { petals, sandstone } from './bark';
import type { Colliders } from './colliders';
import { fallMaterial } from './effects';
import type { Heightfield } from './heightfield';
import { Site, type Landmarks } from './landmarks';
import { rockMaterial, type SurfaceSet } from './surfaces';
import type { Water } from './water';

type Spot = [x: number, y: number, z: number, yaw: number, scale: number];
interface Plan {
  level: number; outline: [number, number, number, number]; spill: [number, number];
  place: Record<string, Spot[]>;
  water: { p: number[]; i: number[] };
}

export const NAME = 'Qingyun Peak';
/** terrace centre on top of the blade; local -z looks into the sunset */
const X = -222, Y = 575, Z = -736, YAW = Math.PI + 0.477, CLOUD = 526;
export const PEAK = [X, Z] as const;
const DIR = 'models/qingyun';
const BASE = new THREE.Matrix4().compose(new THREE.Vector3(X, Y, Z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), YAW), new THREE.Vector3(1, 1, 1));
/** the rock top stays below the pond bed */
const BLADE = new THREE.Matrix4().makeTranslation(0, -0.95, 0).premultiply(BASE);
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(BASE);
const hash = (i: number) => { const v = Math.sin(i * 91.7 + 1.3) * 43758.5453; return v - Math.floor(v); };

/** Register the peak before buildings and forest are laid out: portal, map label and a bald summit under the blade. */
export async function raisePeak(hf: Heightfield, marks: Landmarks) {
  const url = `${import.meta.env.BASE_URL}assets/${DIR}/qingyun.json`, r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const plan = (await r.json()) as Plan, [x, y, z] = plan.place.portal[0], p = at(x, y, z);
  hf.layout.portals.push([NAME, p.x, p.y, p.z]);
  marks.clear.push([X, Z, 30]);
  // cloud clinging to the rim
  hf.layout.mist.unshift(...Array.from({ length: 40 }, (_, i): [number, number, number] => { const a = hash(i) * 6.283, r = 58 + 62 * hash(i + 0.5), q = at(Math.cos(a) * r, -44 + 18 * hash(i + 0.2), 7 + Math.sin(a) * r); return [q.x, q.y, q.z]; }));
  return plan;
}

/** Qingyun Peak, seat of the Qingyun Sword Sect: a sword-shaped cliff carrying the Sword Emperor's garden above a sea of clouds. */
export class Qingyun {
  private near = new THREE.Group();
  private mid = new THREE.Group();
  private sky = new THREE.Group();
  private lods: THREE.LOD[] = [];
  private koi: THREE.InstancedMesh[] = [];
  private cranes?: THREE.InstancedMesh;
  /** 0..1, how much of the view belongs to the peak */
  presence = 0;
  /** where the Sword Emperor sits */
  get sage() { const [x, y, z] = this.plan.place.emperor[0]; return at(x, y, z); }
  private fade = { value: 0 };
  private clouds?: THREE.Mesh;
  /** light bounced up from the cloud deck; an ambient light costs no extra shader work */
  private bounce = new THREE.AmbientLight(0xffe9d2, 0);

  private constructor(private scene: THREE.Scene, private plan: Plan, private a: Assets, private surf: SurfaceSet, private q: Quality) { scene.add(this.near, this.mid, this.sky, this.bounce); }

  static async build(scene: THREE.Scene, plan: Plan, a: Assets, surf: SurfaceSet, leaf: THREE.Material, colliders: Colliders, marks: Landmarks, water: Water, pipe: Pipeline, q: Quality) {
    const o = new Qingyun(scene, plan, a, surf, q), low = q.tier === 'low', map = await o.atlas();
    const foliage = petals(new THREE.MeshStandardMaterial({ map, alphaTest: q.msaa ? 0.3 : 0.45, side: THREE.DoubleSide, roughness: 0.62, vertexColors: true }), 'vec3(1.12, 1.12, .5)'), green = petals(foliage.clone(), 'vec3(.95, 1.05, .45)');
    await Promise.all([
      o.blade(leaf, colliders, low), o.garden(colliders, low), o.trees(leaf, foliage, green, colliders, low), o.plants(green, low), o.buildings(colliders, marks), o.company(colliders, low), o.life(low), o.horizon(pipe, low),
    ]);
    o.waters(water);
    const { outline: [oa, ob, cz, e], level } = plan;
    colliders.terrace = { mat: BASE, inv: BASE.clone().invert(), a: oa, b: ob, cz, e, edge: 0.945, y: Y, water: Y + level };
    return o;
  }

  private async atlas() {
    const t = new THREE.Texture(await this.a.image(`${this.a.textureBase}/qingyun_foliage.webp`));
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = this.q.anisotropy; t.needsUpdate = true;
    return t;
  }

  private matrices(kind: string, share = 1) {
    const l = this.plan.place[kind], n = Math.round(l.length * share), o = new THREE.Object3D();
    return l.slice(0, n).map(([x, y, z, yaw, s]) => { o.position.set(x, y, z); o.rotation.y = yaw; o.scale.setScalar(s); o.updateMatrix(); return new THREE.Matrix4().multiplyMatrices(BASE, o.matrix); });
  }
  private instances(g: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], group: THREE.Object3D, shadow: boolean) {
    const m = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((v, i) => m.setMatrixAt(i, v)); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m);
    return m;
  }
  private lod(levels: THREE.Object3D[], dist: number[], m: THREE.Matrix4) {
    const o = new THREE.LOD(); o.autoUpdate = false;
    levels.forEach((l, i) => o.addLevel(l, dist[i] * this.q.lod, 0.05));
    o.applyMatrix4(m); o.updateMatrixWorld(true); this.scene.add(o); this.lods.push(o);
    return o;
  }

  /** the cliff itself, with pines rooted in its cracks */
  private async blade(leaf: THREE.Material, colliders: Colliders, low: boolean) {
    const use = low ? [1, 2] : [0, 1, 2], models = await Promise.all(use.map((l) => this.a.model(`${DIR}/qingyun_sword_lod${l}`)));
    const levels = models.map((g, i) => {
      const o = g.scene.clone();
      o.traverse((c) => { if (c instanceof THREE.Mesh) { c.material = sandstone((c.material as THREE.MeshStandardMaterial).clone(), this.surf); c.castShadow = i < 2; c.receiveShadow = true; } });
      return o;
    });
    const o = this.lod(levels, low ? [0, 420] : [0, 150, 480], BLADE), cast = levels[low ? 0 : 1];
    const [pine, bush, solid] = await Promise.all([this.a.parts('models/nature/pine_b_lod1'), this.a.parts('models/nature/bush'), this.a.parts(`${DIR}/qingyun_sword_lod1`)]);
    colliders.addGeometry([...solid.values()].map((g) => g.applyMatrix4(BLADE)));
    const ray = new THREE.Raycaster(), grown: Record<string, THREE.BufferGeometry[]> = { leaf: [], bark: [] }, d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    o.updateMatrixWorld(true);
    for (let i = 0, n = 0; i < 420 && n < (low ? 40 : 96); i++) {
      const a = hash(i) * 6.283, h = -12 - 190 * hash(i + 0.31) ** 1.2;
      d.set(-Math.cos(a), 0, -Math.sin(a));
      ray.set(at(Math.cos(a) * 90, h, 7 + Math.sin(a) * 70), d.transformDirection(BASE));
      const hit = ray.intersectObject(cast, true)[0];
      if (!hit) continue;
      const nrm = hit.normal!.clone().transformDirection(hit.object.matrixWorld);
      if (nrm.y < -0.25) continue;
      const tree = hash(i + 0.6) < 0.42 && nrm.y > -0.05, s = tree ? 0.26 + 0.34 * hash(i + 0.2) : 0.9 + 1.5 * hash(i + 0.2);
      const q = new THREE.Quaternion().setFromUnitVectors(up, nrm.multiplyScalar(tree ? 0.45 : 0.8).add(up).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, hash(i + 0.8) * 6.28));
      const m = new THREE.Matrix4().compose(hit.point, q, new THREE.Vector3().setScalar(s));
      for (const [k, g] of tree ? pine : bush) grown[k]?.push(g.clone().applyMatrix4(m));
      n++;
    }
    for (const [k, mat] of [['leaf', leaf], ['bark', this.a.materials.bark]] as const) if (grown[k].length) { const m = new THREE.Mesh(mergeGeometries(grown[k]), mat); m.receiveShadow = true; m.castShadow = !low; this.mid.add(m); }
  }

  private async garden(colliders: Colliders, low: boolean) {
    const g = await this.a.parts(`${DIR}/qingyun_garden`), world = (k: string) => g.get(k)!.applyMatrix4(BASE);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, group: THREE.Object3D, shadow: boolean) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); return m; };
    const ground = world('ground'), slab = world('slab');
    add(ground, soil(this.surf), this.mid, false); add(slab, masonry(this.surf), this.mid, !low);
    colliders.addGeometry([ground.clone(), slab.clone()]);
    add(world('lotus'), flower(), this.near, false);
    const ghost = (k: string, mat: THREE.Material) => { const m = new THREE.Mesh(g.get(k)!, mat); m.layers.set(WATER_LAYER); m.renderOrder = 4; this.near.add(m); return m; };
    const s = ghost('spirit', spirit()), [x, y, z, yaw, k] = this.plan.place.dragon[0];
    s.matrixAutoUpdate = false; s.matrix.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3().setScalar(k)).premultiply(BASE);
    const qi = ghost('qi', stream()); qi.matrixAutoUpdate = false; qi.matrix.copy(BASE);
    const rock = await Promise.all(['a', 'b', 'c'].map(async (n) => (await this.a.parts(`models/nature/rock_${n}${low ? '_low' : ''}`)).get('rock')!)), mat = rockMaterial(this.surf, { moss: 0.8, scale: 1.5, tint: '#c4bfb0' }), all = this.matrices('rock');
    rock.forEach((r, i) => this.instances(r, mat, all.filter((_, j) => j % 3 === i), this.mid, !low));
    this.plan.place.rock.forEach(([x, y, z, , s]) => { if (s > 0.7) { const p = at(x, y, z); colliders.addTrunk(p.x, p.z, p.y, s * 0.85, s, 'rock'); } });
    // koi patrol on slow ellipses
    ['koi_a', 'koi_b', 'koi_c', 'koi_a'].forEach((k, i) => { const m = new THREE.InstancedMesh(g.get(k)!, fish(), low ? 2 : [5, 3, 3, 4][i]); m.frustumCulled = false; m.receiveShadow = true; m.userData.seed = i * 7; this.near.add(m); this.koi.push(m); });
  }

  private async trees(leaf: THREE.Material, foliage: THREE.Material, green: THREE.Material, colliders: Colliders, low: boolean) {
    const bark = mossyBark(this.a.materials.bark), dress = async (path: string, mats: Record<string, THREE.Material>, shadow: boolean) => {
      const o = new THREE.Group();
      for (const [k, g] of await this.a.parts(path)) { const m = new THREE.Mesh(g, mats[k]); m.castShadow = shadow; m.receiveShadow = true; o.add(m); }
      return o;
    };
    const gold = { bark, leaf: foliage }, weep = { bark, leaf: green }, lv = low ? [1, 2] : [0, 1, 2];
    this.lod(await Promise.all(lv.map((l) => dress(`${DIR}/qingyun_bodhi_lod${l}`, gold, true))), low ? [0, 160] : [0, 75, 260], this.matrices('bodhi')[0]);
    const [bx, by, bz] = this.plan.place.bodhi[0], t = at(bx, by, bz); colliders.addTrunk(t.x, t.z, t.y, 1.75, 6);
    for (const [i, m] of this.matrices('willow').entries()) {
      const w = low ? [await dress(`${DIR}/qingyun_willow_lod1`, weep, true)] : [await dress(`${DIR}/qingyun_willow_lod0`, weep, true), await dress(`${DIR}/qingyun_willow_lod1`, weep, true)];
      this.lod([...w, new THREE.Group()], low ? [0, 260] : [0, 45, 420], m);
      const [x, y, z, , s] = this.plan.place.willow[i], p = at(x, y, z); colliders.addTrunk(p.x, p.z, p.y, 0.45 * s, 4, 'tree');
    }
    const blossom = new Map<string, THREE.Material>();
    const peach = async (l: number) => {
      const o = (await this.a.model(`models/showcase/peach_lod${l}`)).scene.clone();
      o.traverse((c) => { if (c instanceof THREE.Mesh) { const s = c.material as THREE.MeshStandardMaterial, k = `${s.name}${l}`; if (!blossom.has(k)) blossom.set(k, s.name === 'blossom' ? petals(s.clone()) : s); c.material = blossom.get(k)!; c.castShadow = true; c.receiveShadow = true; } });
      return o;
    };
    for (const m of this.matrices('peach')) this.lod(low ? [await peach(2), new THREE.Group()] : [await peach(1), await peach(2), new THREE.Group()], low ? [0, 260] : [0, 32, 420], m);
    // garden pines and the bamboo grove share the forest's materials
    for (const [kind, near, far, d] of [['pine', 'pine_b_lod0', 'pine_b_lod1', 60], ['bamboo', 'bamboo_lod0', 'bamboo_lod1', 40]] as const) {
      const list = this.matrices(kind), merged = async (path: string) => {
        const o = new THREE.Group();
        for (const [k, g] of await this.a.parts(`models/nature/${path}`)) { const m = new THREE.Mesh(mergeGeometries(list.map((v) => g.clone().applyMatrix4(v))), k === 'leaf' ? leaf : kind === 'bamboo' ? culm() : this.a.materials.bark); m.castShadow = true; m.receiveShadow = true; o.add(m); }
        return o;
      };
      this.lod(low ? [await merged(far), new THREE.Group()] : [await merged(near), await merged(far), new THREE.Group()], low ? [0, 300] : [0, d, 480], new THREE.Matrix4()).userData.home = true;
      for (const [x, y, z, , s] of this.plan.place[kind]) { const p = at(x, y, z); colliders.addTrunk(p.x, p.z, p.y, kind === 'pine' ? 0.5 * s + 0.1 : 0.35, 4, 'tree'); }
    }
  }

  private async plants(foliage: THREE.MeshStandardMaterial, low: boolean) {
    const g = await this.a.parts(`${DIR}/qingyun_plants`), k = low ? 0.5 : 1;
    for (const n of ['lily', 'azalea', 'hosta', 'reed', 'shrub']) this.instances(g.get(n)!, foliage, this.matrices(n, n === 'lily' ? 1 : k), this.near, !low && n !== 'reed');
    this.instances(g.get('tuft')!, petals(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), 'vec3(1., 1., .5)', 0.8), this.matrices('tuft', low ? 0.22 : this.q.tier === 'medium' ? 0.6 : 1), this.near, false);
    // gold leaves: resting on stone and water, and drifting down from the crown
    const q = new THREE.PlaneGeometry(0.17, 0.17).rotateX(-Math.PI / 2), uv = q.getAttribute('uv') as THREE.BufferAttribute, map = foliage.map!;
    for (let i = 0; i < 4; i++) uv.setXY(i, (2 + uv.getX(i)) / 4, (3 + uv.getY(i)) / 4);
    this.instances(q, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }), this.matrices('fallen', low ? 0.4 : 1), this.near, false);
    const n = low ? 40 : 150, drift = new THREE.InstancedMesh(q, falling(map), n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) drift.setMatrixAt(i, m.setPosition(at(-20 + 34 * hash(i), 14 * hash(i + 0.5), -12 + 26 * hash(i + 0.25))));
    drift.frustumCulled = false; this.near.add(drift);
  }

  private async buildings(colliders: Colliders, marks: Landmarks) {
    const s = new Site(this.a), jobs: Promise<void>[] = [], P = this.plan.place, lamp = (x: number, y: number, z: number, power: number) => marks.lamps.push({ p: at(x, y, z), color: 0xffa04a, power });
    for (const [kind, model] of [['pavilion', 'qingyun_pavilion'], ['bridge', 'qingyun_bridge'], ['house', 'house_b'], ['stele', 'qingyun_stele'], ['table', 'qingyun_table'], ['lantern', 'qingyun_lantern'], ['sword', 'qingyun_blade']])
      for (const [x, y, z, yaw, k] of P[kind]) { const p = at(x, y, z); jobs.push(s.put(model, p.x, p.y, p.z, yaw + YAW, k, kind !== 'sword')); if (kind === 'lantern') lamp(x, y + 1.3 * k, z, 9); }
    const [px, py, pz] = P.pavilion[0], [hx, hy, hz, hw] = P.house[0]; lamp(px, py + 3, pz, 26); lamp(hx + Math.sin(hw) * 5, hy + 2.6, hz + Math.cos(hw) * 5, 16);
    await Promise.all(jobs);
    s.build(this.mid, colliders);
    // inscription
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!; cv.width = 256; cv.height = 640;
    c.font = '190px "Noto Serif CJK SC", "Songti SC", "STKaiti", "KaiTi", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; [...'青云峰'].forEach((g, i) => c.fillText(g, 128, 115 + i * 205));
    const t = new THREE.CanvasTexture(cv), [x, y, z, yaw] = P.stele[0], m = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.63), new THREE.MeshStandardMaterial({ color: 0xc9973f, metalness: 0.6, roughness: 0.4, alphaMap: t, transparent: true, depthWrite: false }));
    m.position.set(0, 2.15, 0.24); m.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z).premultiply(BASE)); this.near.add(m);
  }

  /** the Sword Emperor with his nine-tailed fox and horned wolf */
  private async company(colliders: Colliders, low: boolean) {
    for (const k of ['emperor', 'fox', 'wolf']) {
      const o = (await this.a.model(`${DIR}/qingyun_${k}`)).scene.clone(), m = this.matrices(k)[0], [x, y, z, , s] = this.plan.place[k][0], p = at(x, y, z);
      o.applyMatrix4(m); o.traverse((c) => { if (c instanceof THREE.Mesh) { const t = (c.material = (c.material as THREE.MeshStandardMaterial).clone()) as THREE.MeshStandardMaterial; if (k === 'wolf') { if (/body|fur/.test(t.name)) t.color.multiplyScalar(2.6); } else t.color.multiply(CREAM); c.castShadow = !low || c.material.name !== 'fur'; c.receiveShadow = true; } });
      this.near.add(o); colliders.addTrunk(p.x, p.z, p.y, 0.75 * s, 1.4);
    }
  }

  private async life(low: boolean) {
    const { scene } = await this.a.model(`${DIR}/qingyun_crane`), list: THREE.BufferGeometry[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld), n = g.getAttribute('position').count, c = (o.material as THREE.MeshStandardMaterial).color, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g);
    });
    const m = new THREE.InstancedMesh(mergeGeometries(list), wings(), low ? 3 : 6); m.frustumCulled = false; this.cranes = m; this.sky.add(m);
  }

  /** distant ranges standing in a sea of clouds, only drawn from above it */
  private async horizon(pipe: Pipeline, low: boolean) {
    const g = await this.a.parts(`${DIR}/qingyun_peaks`), o = new THREE.Object3D();
    ['peak_a', 'peak_b'].forEach((k, s) => {
      const n = 15, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), m = new THREE.InstancedMesh(g.get(k)!, dissolve(mat, this.fade), n);
      for (let i = 0; i < n; i++) {
        const j = i * 2 + s, a = -Math.PI / 2 + (hash(j) - 0.5) * (i < 11 ? 2.2 : 6.28), d = 420 + 2300 * hash(j + 0.4) ** 1.25, r = 110 + d * (0.07 + 0.10 * hash(j + 0.7));
        o.position.copy(at(Math.cos(a) * d, 0, Math.sin(a) * d)).setY(CLOUD - 26); o.rotation.y = hash(j + 0.9) * 6.28; o.scale.set(r, r * (0.42 + 0.3 * hash(j + 0.1)), r); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      }
      m.computeBoundingSphere(); this.sky.add(m);
    });
    const n = low ? 90 : 170, pos: number[] = [], idx: number[] = [], f = (i: number) => { const t = (i / n) * 2 - 1; return Math.sign(t) * (Math.abs(t) * 620 + Math.abs(t) ** 4 * 6400); };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(f(i), 0, f(j));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); c.setIndex(idx);
    const m = new THREE.Mesh(c, cloudSea(pipe, this.fade)); m.frustumCulled = false; m.layers.set(WATER_LAYER); m.renderOrder = 2.5; m.position.y = CLOUD; this.clouds = m; this.sky.add(m);
  }

  private waters(water: Water) {
    const { p, i } = this.plan.water, n = p.length / 3, pos = new Float32Array(n * 3), bed = new Float32Array(n), { level, spill: [sx, sw] } = this.plan;
    for (let k = 0; k < n; k++) { at(p[k * 3], level, p[k * 3 + 1]).toArray(pos, k * 3); bed[k] = Y + p[k * 3 + 2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aGround', new THREE.BufferAttribute(bed, 1)); g.setIndex(i); g.computeBoundingSphere();
    this.mid.add(water.pool(g));
    // over the rim into the clouds, and from the pavilion crag
    const P: number[] = [], U: number[] = [], I: number[] = [];
    for (const [x, y, z, dx, dz, w, drop] of [[sx, level, -26.6, 0, -1, sw * 2, 124], [33.5, 0.2, -20.4, 0.72, -0.69, 3.2, 122]])
      for (let layer = 0; layer < 2; layer++) {
        const base = P.length / 3, nx = 10, ny = 30;
        for (let j = 0; j <= ny; j++) for (let k = 0; k <= nx; k++) {
          const v = j / ny, u = k / nx - 0.5, out = 5.5 * Math.sqrt(v) + layer * 0.5 + 0.2 * Math.sin(k * 1.9 + layer * 2), ww = w * (1 + 0.5 * v) - layer * 0.5;
          at(x + dx * out - dz * u * ww, y + 0.04 - drop * v ** 1.6, z + dz * out + dx * u * ww).toArray(P, P.length); U.push(u * ww, v ** 1.6 * drop);
        }
        for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) { const c = base + j * (nx + 1) + k; I.push(c, c + nx + 1, c + 1, c + 1, c + nx + 1, c + nx + 2); }
      }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); f.setIndex(I);
    const m = new THREE.Mesh(f, fallMaterial()); m.layers.set(WATER_LAYER); m.renderOrder = 2; this.mid.add(m);
  }

  private veiled: [THREE.Object3D, number][] = [];
  /** Skip everything that lies wholly beneath the closed cloud deck. Uses layers, because each system drives `visible` itself. */
  private veil(on: boolean) {
    if (on === this.veiled.length > 0) return;
    if (!on) { for (const [o, mask] of this.veiled) o.layers.mask = mask; this.veiled = []; return; }
    const own = new Set<THREE.Object3D>([this.near, this.mid, this.sky, ...this.lods]), box = new THREE.Box3();
    for (const top of this.scene.children) {
      if (own.has(top) || top.renderOrder === 1000) continue;
      const list: THREE.Mesh[] = []; let alive = false;
      top.traverse((o) => { if (o instanceof THREE.SkinnedMesh) alive = true; else if (o instanceof THREE.Mesh && !(o.geometry instanceof THREE.InstancedBufferGeometry)) list.push(o); });
      if (!alive) for (const o of list) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        if (o instanceof THREE.InstancedMesh || box.copy(o.geometry.boundingBox!).applyMatrix4(o.matrixWorld).max.y < CLOUD - 30) { this.veiled.push([o, o.layers.mask]); o.layers.mask = 0; }
      }
    }
  }

  update(time: number, camera: THREE.Camera) {
    const c = camera.position, d = Math.hypot(c.x - X, c.y - Y, c.z - Z), k = this.q.lod;
    this.near.visible = d < 130 * (0.5 + 0.5 * k); this.mid.visible = d < 700 * k;
    this.presence = 1 - THREE.MathUtils.smoothstep(d, 70, 260);
    this.bounce.intensity = this.presence * (0.1 + 0.65 * THREE.MathUtils.smoothstep(G.uSun.value.y, -0.02, 0.2) * (1 - G.uNight.value));
    this.fade.value = THREE.MathUtils.smoothstep(c.y, CLOUD + 8, CLOUD + 46); this.sky.visible = this.fade.value > 0; this.veil(this.fade.value === 1);
    for (const o of this.lods) {
      if (!o.userData.home) { o.update(camera); continue; }
      let i = o.levels.length - 1; while (i && d < o.levels[i].distance) i--;
      o.levels.forEach((l, j) => (l.object.visible = i === j));
    }
    if (this.clouds) { this.clouds.position.x = Math.round(c.x / 20) * 20; this.clouds.position.z = Math.round(c.z / 20) * 20; }
    if (this.near.visible) this.koi.forEach((m) => {
      for (let i = 0; i < m.count; i++) {
        const s = m.userData.seed + i, w = (0.05 + 0.05 * hash(s)) * (hash(s + 0.4) > 0.5 ? 1 : -1), a = time * w + hash(s + 0.2) * 6.28, rx = 2.2 + 3.4 * hash(s + 0.6), rz = 1.8 + 2.8 * hash(s + 0.7), cx = 4 + 5 * hash(s + 0.8), cz = 4.5 + 4 * hash(s + 0.9);
        _p.set(cx + Math.cos(a) * rx, this.plan.level - 0.12 - 0.12 * hash(s + 0.3), cz + Math.sin(a) * rz);
        _q.setFromAxisAngle(_up, Math.atan2(Math.sin(a) * rx * w, -Math.cos(a) * rz * w)); m.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(1 + 0.55 * hash(s + 0.5))).premultiply(BASE));
      }
      m.instanceMatrix.needsUpdate = true;
    });
    if (this.sky.visible && this.cranes) {
      for (let i = 0; i < this.cranes.count; i++) {
        const w = 0.05 + 0.012 * (i % 3), a = time * w + 1.1 + i * (i < 4 ? 0.09 : 2), r = 62 + (i % 4) * 7;
        _p.set(12 + Math.cos(a) * r * 1.2, 15 + i * 2.2 + 2 * Math.sin(time * 0.3 + i), -58 + Math.sin(a) * r);
        _q.setFromEuler(_e.set(0, Math.atan2(-Math.sin(a) * 1.2, Math.cos(a)), 0.22, 'YXZ')); this.cranes.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(1.5)).premultiply(BASE));
      }
      this.cranes.instanceMatrix.needsUpdate = true;
    }
  }
}
const CREAM = new THREE.Color().setRGB(0.80, 0.74, 0.66);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);

/** world-space layered shading driven by vertex colour; `body` fills `Surf S` */
const layered = (s: SurfaceSet, key: string, body: string) => patch(new THREE.MeshStandardMaterial({ vertexColors: true }), key, (sh) => {
  Object.assign(sh.uniforms, s.uniforms);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWN;\n${NOISE_GLSL}\n${s.glsl}`)
    .replace('#include <map_fragment>', `vec3 tN = normalize(vWN); float dist = length(vJadeW - cameraPosition), macro = jFbm(vJadeW.xz * .16); surfInit(vJadeW); Surf S;\n${body}\ndiffuseColor.rgb = S.col;`)
    .replace('#include <color_fragment>', '')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = S.rough;')
    .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize((viewMatrix * vec4(S.n, 0.)).xyz); vec3 nonPerturbedNormal = normal;')
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= S.ao; reflectedLight.directDiffuse *= mix(1., S.ao, .4);');
}) as THREE.MeshStandardMaterial;

const MOSS = 'vec3 mossCol = mix(vec3(.085, .14, .025), vec3(.26, .32, .06), jNoise(vJadeW.xz * 5. + vJadeW.y * 3.) * .7 + .3 * macro);';
const soil = (s: SurfaceSet) => layered(s, 'qy-soil', `
  S = surfTop(L_GRASS, vJadeW, tN, dist); S.col *= mix(vec3(.95, 1.30, .62), vec3(1.5, 1.6, .85), macro);
  ${MOSS} Surf M = surfTop(L_FOREST, vJadeW, tN, dist, 1.8); M.col = mossCol * (.6 + M.h * .9); S = surfMix(S, M, clamp(vColor.g * 1.1 + macro - .55, 0., 1.));
  if (vColor.r > .01) { Surf P = surfTop(L_PATH, vJadeW, tN, dist); P.col = mix(P.col * vec3(1., .92, .76), mossCol, smoothstep(.40, .62, macro + (1. - vColor.r) * .3) * .75); S = surfMix(S, P, vColor.r); }
  float depth = ${(Y - 0.3).toFixed(2)} - vJadeW.y; float rk = max(vColor.b, smoothstep(.0, .4, depth)); if (rk > .01) { Surf R = surfTri(L_ROCK, vJadeW, tN, dist, 1.4); R.col *= mix(vec3(1.), vec3(1.3, 1.75, 1.6), smoothstep(0., .4, depth) * smoothstep(.8, .4, vColor.b)); R.col = mix(R.col, mix(mossCol, R.col * mix(vec3(.42, .37, .31), vec3(.95, .80, .60), macro), smoothstep(.2, 1.6, depth + macro * 2. - 1.)), smoothstep(.5, .9, vColor.b)); S = surfMix(S, R, rk); }`);
const masonry = (s: SurfaceSet) => layered(s, 'qy-stone', `
  S = surfTri(L_ROCK, vJadeW, tN, dist, 2.6); S.col = vColor.rgb * clamp(dot(S.col, vec3(.333)) * 5.6, .6, 1.6); S.n = normalize(mix(tN, S.n, .75));
  ${MOSS} float ms = smoothstep(.36, .66, jFbm(vJadeW.xz * .9 + vJadeW.y * 1.3) + (1. - tN.y) * .32 - .06); S.col = mix(S.col, mossCol, ms * .85); S.rough = mix(S.rough, .95, ms);
  float wet = smoothstep(.16, -.02, vJadeW.y - ${(Y - 0.22).toFixed(2)}); S.col *= 1. - .45 * wet; S.rough *= 1. - .5 * wet;`);

/** the forest's bark with moss on whatever faces the sky */
const mossyBark = (src: THREE.MeshStandardMaterial) => {
  const m = src.clone(); m.color.setRGB(1.75, 1.5, 1.22);
  return patch(m, 'qy-bark', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWN;\n${NOISE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float macro = jFbm(vJadeW.xz * .8 + vJadeW.y * .6); ${MOSS} float h = vJadeW.y - ${Y.toFixed(1)}; float k = smoothstep(.42, .78, normalize(vWN).y * .55 + macro * .75 + .22 * smoothstep(5., 0., h) - .10 * smoothstep(5., 12., h)); diffuseColor.rgb = mix(diffuseColor.rgb, mossCol * 1.1, k * .9); }`);
  });
};
let _culm: THREE.Material | undefined;
/** jointed green bamboo canes */
const culm = () => (_culm ??= patch(new THREE.MeshStandardMaterial({ color: 0x7f9a3f, roughness: 0.42 }), 'qy-culm', (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}`).replace('#include <map_fragment>', 'float jt = fract(vJadeW.y * 2.4 + jHash(floor(vJadeW.xz * 1.3)) * 3.); diffuseColor.rgb *= mix(vec3(.62, .80, .55), vec3(1.15, 1.08, .85), jNoise(vJadeW.xz * 2.)) * (1. - .45 * smoothstep(.05, .0, jt)) * (1. + .35 * smoothstep(.12, .05, jt) * step(.05, jt));');
}));
const flower = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5 }), 'qy-lotus', (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * jadeSun(vJadeW) * .16;
    #endif`);
});
const fish = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.35 }), 'qy-koi', (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _wind; uniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime * 5. + instanceMatrix[3].x * .01 + float(gl_InstanceID) * 2. - position.z * 6.) * .11 * _wind.x * _wind.x;');
});
const wings = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), 'qy-crane', (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float t = uTime * 4.2 + float(gl_InstanceID) * 1.7, w = max(abs(position.x) - .08, 0.); transformed.y += (sin(t) * .55 + .12) * w + sin(t - 1.) * .35 * w * w; }');
});
/** leaves tumbling from the crown, looping over 14 m */
const falling = (map: THREE.Texture) => patch(new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }), 'qy-fall', (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { float id = float(gl_InstanceID), a = uTime * (1.1 + fract(id * .37)) + id, b = uTime * .8 + id * 2.; float c = cos(a), s = sin(a); transformed = vec3(transformed.x, transformed.z * s, transformed.z * c); c = cos(b); s = sin(b); transformed.xy = mat2(c, s, -s, c) * transformed.xy;
      float y = instanceMatrix[3].y - ${Y.toFixed(1)}; transformed.y += mod(y - uTime * (.45 + .3 * fract(id * .61)), 14.) - y; transformed.xz += vec2(sin(uTime * .6 + id), cos(uTime * .5 + id * 1.3)) * .9; }`);
});
const dissolve = (m: THREE.MeshStandardMaterial, fade: THREE.IUniform) => patch(m, 'qy-peak', (sh) => {
  sh.uniforms.uFade = fade;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uFade;\n${NOISE_GLSL}`)
    .replace('#include <map_fragment>', 'if (fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) > uFade) discard;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec2 p = vJadeW.xz * .05 + vJadeW.y * .02; float h = jFbm(p); vec3 g = vec3(jFbm(p + vec2(.12, 0.)) - h, 0., jFbm(p + vec2(0., .12)) - h); normal = normalize(normal - (viewMatrix * vec4(g, 0.)).xyz * 3.5); diffuseColor.rgb *= .7 + .6 * h; }');
});

const GHOST = 'varying vec3 vP, vN; varying vec4 vW; attribute vec4 _wind; void main(){ vW = _wind; vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }';
const spirit = () => new THREE.ShaderMaterial({
  uniforms: { ...G }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: GHOST.replace('vec4 p = modelMatrix * vec4(position, 1.);', 'vec4 p = modelMatrix * vec4(position + vec3(0., 1., .6) * sin(position.x * 2.6 - uTime * 1.4 + _wind.y * 6.) * .06 * (1. + _wind.x), 1.);').replace('void main', 'uniform float uTime; void main'),
  fragmentShader: `varying vec3 vP, vN; varying vec4 vW; uniform float uTime, uNight;\n${NOISE_GLSL}
    void main(){ vec3 V = normalize(cameraPosition - vP); float rim = pow(1. - abs(dot(normalize(vN), V)), 1.6), n = jFbm(vP.xy * 1.6 + vec2(-uTime * .5, vW.y * 9.)); float a = (.10 + rim * .75) * (.55 + .9 * n) * smoothstep(0., .1, vW.x + .05) * (vW.w < .9 ? smoothstep(1., .25, vW.x) : 1.);
      gl_FragColor = vec4(mix(vec3(1., .86, .62), vec3(.85, .97, 1.), n) * a * mix(.62, .5, uNight), 1.); }`,
});
const stream = () => new THREE.ShaderMaterial({
  uniforms: { ...G }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: GHOST,
  fragmentShader: `varying vec3 vP, vN; varying vec4 vW; uniform float uTime;\n${NOISE_GLSL}
    void main(){ float u = vW.y * 2. - 1., k = vW.x, l = 0.; for (int i = 0; i < 4; i++) { float f = float(i), c = .55 * sin(k * (9. + f * 2.) - uTime * (.9 + f * .2) + f * 1.9); l += .035 / (abs(u - c) + .045); } l *= (1. - u * u) * smoothstep(0., .12, k) * smoothstep(1., .75, k) * (.6 + .6 * jNoise(vec2(k * 14. - uTime * 1.4, u)));
      gl_FragColor = vec4(vec3(.16, .95, .90) * l * .55 + vec3(.5, 1., 1.) * pow(l, 3.) * .08, 1.); }`,
});

/** displaced billows lit by the sun, feathered where they meet rock */
const cloudSea = (pipe: Pipeline, fade: THREE.IUniform) => {
  const shape = `float bil(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { float n = jNoise(p); s += a * (1. - abs(n * 2. - 1.) * (i == 0 ? .0 : .9)) * (i == 0 ? n * 1.6 : 1.); p = mat2(.8, .6, -.6, .8) * p * 2.07 + 11.3; a *= .48; } return s; }
    float swell(vec2 p){ return bil(p * .0062 + uTime * vec2(.0035, .0021)) * 64. - 38. + smoothstep(70., 300., distance(p, vec2(${X}., ${Z}.))) * (jNoise(p * .0031 + 4.) * 58. - 14.); }`;
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uFade: fade, tScene: { value: pipe.copy.texture }, uRes: { value: pipe.resolution } }, transparent: true,
    vertexShader: `varying vec3 vP; varying float vV; uniform float uTime;\n${NOISE_GLSL}\n${shape}
      void main(){ vec3 p = (modelMatrix * vec4(position, 1.)).xyz; p.y += swell(p.xz); vP = p; vec4 v = viewMatrix * vec4(p, 1.); vV = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 vP; varying float vV; uniform sampler2D tScene; uniform vec2 uRes; uniform float uTime, uFade, uNight; uniform vec3 uSunColor;\n${NOISE_GLSL}\n${FOG_GLSL}\n${shape}
      void main(){ float dist = length(vP - cameraPosition), e = 5. + dist * .012, h = swell(vP.xz); float d1 = jFbm(vP.xz * .018 + uTime * .012), d2 = jFbm(vP.xz * .018 + vec2(.35, .2) + uTime * .012), lump = (d1 - .5) * smoothstep(1800., 300., dist);
        vec3 N = normalize(vec3(h - swell(vP.xz + vec2(e, 0.)), e * 1.1, h - swell(vP.xz + vec2(0., e))) + vec3(d1 - d2, 0., d1 - d2) * 26. * smoothstep(1800., 300., dist)), V = normalize(vP - cameraPosition);
        float gap = max(texture2D(tScene, gl_FragCoord.xy / uRes).a - vV, 0.) * dist / max(vV, .01); float puff = jFbm(vP.xz * .03 + uTime * .02);
        float a = smoothstep(0., 60., gap + (puff - .5) * 40.) * uFade; float wrap = max(dot(N, uSun) * .72 + .28, 0.), top = smoothstep(-34., 40., h), s = max(dot(V, uSun), 0.);
        vec3 col = uSunColor * (wrap * (.13 + .15 * top) + pow(s, 6.) * .22 * top) + uFogCool * (.30 + .62 * top + lump * .5) + .008;
        gl_FragColor = vec4(jadeFog(col, cameraPosition, vP), a); }`,
  });
};
