import * as THREE from 'three';
import { foliageMaterial, type Assets } from '../core/assets';
import type { Quality } from '../core/quality';
import { patch } from '../shaders/globals';
import type { Colliders } from './colliders';
import type { Heightfield } from './heightfield';

export const SPECIES = ['pine_a', 'pine_b', 'conifer', 'broad', 'maple', 'palm', 'bamboo'] as const;
type Kind = (typeof SPECIES)[number];
/** trunk collision radius, impostor half width, impostor height */
const INFO: Record<Kind, { trunk: number; w: number; h: number }> = {
  pine_a: { trunk: 0.42, w: 8, h: 12 }, pine_b: { trunk: 0.34, w: 6.5, h: 10 }, conifer: { trunk: 0.34, w: 5, h: 18.5 }, broad: { trunk: 0.42, w: 7.5, h: 14 },
  maple: { trunk: 0.34, w: 6.5, h: 11 }, palm: { trunk: 0.26, w: 7, h: 13 }, bamboo: { trunk: 0.7, w: 4.5, h: 11 },
};
const CELL = 32;

const hash = (x: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
export const vnoise = (x: number, z: number) => {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j, 0) * (1 - u) + hash(i + 1, j, 0) * u) * (1 - v) + (hash(i, j + 1, 0) * (1 - u) + hash(i + 1, j + 1, 0) * u) * v;
};

interface Item { k: number; x: number; y: number; z: number; m: THREE.Matrix4 }

/** Trees with three detail levels: full mesh, reduced mesh, baked impostor. */
export class Forest {
  private cells = new Map<number, Item[]>();
  private near: THREE.InstancedMesh[][] = [];
  private mid: THREE.InstancedMesh[][] = [];
  private low: THREE.InstancedMesh[][] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private r0: number;
  private r1: number;
  private far = { value: 0 };
  count = 0;

  constructor(private scene: THREE.Scene, private hf: Heightfield, private q: Quality, private blocked: (x: number, z: number) => boolean) {
    this.r0 = 48 * q.lod; this.r1 = 185 * q.lod;
    this.far.value = this.r1;
  }

  async build(assets: Assets, atlas: THREE.Texture, colliders: Colliders, renderer: THREE.WebGLRenderer) {
    const leaf = foliageMaterial(atlas, this.q.msaa > 0), mats: Record<string, THREE.Material> = { bark: assets.materials.bark, leaf };
    const full: Map<string, THREE.BufferGeometry>[] = [];
    for (const s of SPECIES) {
      const [a, b] = await Promise.all([0, 1].map((l) => assets.parts(`models/nature/${s}_lod${l}`)));
      full.push(a);
      const make = (g: Map<string, THREE.BufferGeometry>, cap: number, shadow: boolean) => [...g].map(([n, geo]) => {
        const m = new THREE.InstancedMesh(geo, mats[n], cap);
        m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
        this.scene.add(m);
        return m;
      });
      this.near.push(make(a, 260, true)); this.mid.push(make(b, 900, true)); this.low.push(make(b, 2600, false));
    }
    this.plant(colliders);
    this.impostors(renderer, full, atlas, assets.materials.bark.map!);
  }

  private plant(colliders: Colliders) {
    const { hf } = this, step = 5.4 / Math.sqrt(this.q.scatterDensity), n = Math.floor(hf.half * 2 / step), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3();
    const { village: v, pavilion: pv, karst } = hf.layout;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -hf.half + (i + hash(i, j, 1)) * step, z = -hf.half + (j + hash(i, j, 2)) * step, y = hf.height(x, z);
        if (y < 1.6) continue;
        const forest = hf.maskAt(x, z, 2), path = hf.maskAt(x, z, 0), dice = hash(i, j, 3);
        if (path > 0.15 || hf.farmAt(x, z, 0) + hf.farmAt(x, z, 1) > 0.05) continue;
        const wet = hf.maskAt(x, z, 1), slope = hf.slope(x, z), n1 = vnoise(x * 0.011, z * 0.011), n2 = vnoise(x * 0.03 + 50, z * 0.03);
        const shore = y < 7.5, dv = Math.hypot(x - v[0], z - v[1]);
        let k: Kind | undefined;
        const crag = karst.some((t) => (x - t[0]) ** 2 + (z - t[2]) ** 2 < t[3] * t[3] && y > t[1] + t[4] * 0.3);
        if (wet > 0.15 || slope > (crag ? 2.6 : 1.5)) continue;
        if (crag) { if (dice < 0.8) k = n2 > 0.35 ? (dice * 7 % 1 > 0.5 ? 'pine_a' : 'pine_b') : 'conifer'; }
        else if (shore) { if (dice < 0.07 + 0.16 * Math.max(0, n2 - 0.55) && y > 2.1) k = 'palm'; }
        else if (dice < forest * 0.86) {
          if (dv > v[2] && dv < v[2] + 40 && n2 > 0.52) k = 'bamboo';
          else if (y > 175 || n1 > 0.63) k = 'conifer';
          else if (n1 > 0.52 && y > 60) k = dice * 7 % 1 > 0.5 ? 'pine_a' : 'pine_b';
          else if (n2 > 0.74) k = 'maple';
          else k = dice * 13 % 1 > 0.22 ? 'broad' : 'conifer';
        } else if (dice > 0.985 && slope < 0.6) k = y > 60 ? (n2 > 0.5 ? 'pine_a' : 'pine_b') : 'broad';
        if (k && Math.hypot(x - pv[0], z - pv[2]) < 11) k = undefined;
        if (!k || this.blocked(x, z)) continue;
        const sc = (crag ? 0.72 : 1) * (0.78 + 0.5 * hash(i, j, 5)) * (y > 230 ? 0.72 : 1);
        this.add(k, p.set(x, y - 0.1, z), q.setFromAxisAngle(up, hash(i, j, 4) * 6.283), s.setScalar(sc), colliders);
      }
    // composed pines around the pavilion terrace
    for (const [dx, dz, r, sc] of [[-10.5, 7, 0.4, 1.0], [11, -9, 2.6, 1.15], [-9, -10.5, 5.2, 0.9], [13, 6.5, 1.4, 0.85]]) {
      const x = pv[0] + dx, z = pv[2] + dz;
      this.add(dx < 0 ? 'pine_b' : 'pine_a', p.set(x, hf.height(x, z) - 0.15, z), q.setFromAxisAngle(up, r), s.setScalar(sc), colliders);
    }
  }

  private add(kind: Kind, p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3, colliders: Colliders) {
    const k = SPECIES.indexOf(kind), key = this.key(p.x, p.z), it: Item = { k, x: p.x, y: p.y, z: p.z, m: new THREE.Matrix4().compose(p, q, s) };
    (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(it);
    colliders.addTrunk(p.x, p.z, p.y, INFO[kind].trunk * s.x, INFO[kind].h * s.x * 0.7);
    this.count++;
  }

  private key = (x: number, z: number) => (Math.floor((z + 2048) / CELL) << 8) + Math.floor((x + 2048) / CELL);

  update(cam: THREE.Vector3) {
    if (this.last.distanceToSquared(cam) < 16) return;
    this.last.copy(cam);
    const n = SPECIES.map(() => [0, 0, 0]), { r0, r1 } = this, c = Math.ceil(r1 / CELL), rs = Math.max(this.q.shadowRadius, r0);
    for (let b = -c; b <= c; b++)
      for (let a = -c; a <= c; a++)
        for (const it of this.cells.get(this.key(cam.x + a * CELL, cam.z + b * CELL)) ?? []) {
          const d = Math.hypot(it.x - cam.x, it.z - cam.z, (it.y - cam.y) * 0.6);
          if (d > r1) continue;
          let l = d < r0 ? 0 : d < rs ? 1 : 2;
          const sets = [this.near, this.mid, this.low];
          while (l < 2 && n[it.k][l] >= sets[l][it.k][0].instanceMatrix.count) l++;
          const set = sets[l][it.k];
          if (n[it.k][l] >= set[0].instanceMatrix.count) continue;
          const i = n[it.k][l]++;
          for (const m of set) m.setMatrixAt(i, it.m);
        }
    [this.near, this.mid, this.low].forEach((sets, l) => sets.forEach((set, k) => set.forEach((m) => {
      m.count = n[k][l];
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true;
    })));
  }

  /** Render every species once from the side, then draw distant trees as camera-facing quads. */
  private impostors(renderer: THREE.WebGLRenderer, full: Map<string, THREE.BufferGeometry>[], atlas: THREE.Texture, bark: THREE.Texture) {
    const W = 256, H = 512, rt = new THREE.WebGLRenderTarget(W * 8, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace });
    const mk = (map: THREE.Texture, leaf: boolean) => new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { t: { value: map } },
      vertexShader: 'attribute vec4 color; varying vec2 u; varying float o; void main(){ u = uv; o = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D t; varying vec2 u; varying float o; void main(){ vec4 c = texture2D(t, u${leaf ? '' : ' * .7'}); ${leaf ? 'if (c.a < .35) discard;' : ''} gl_FragColor = vec4(sqrt(c.rgb * mix(.45, 1.1, o)), 1.); }`,
    });
    const ml = mk(atlas, true), mb = mk(bark, false), old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    SPECIES.forEach((s, k) => {
      const sc = new THREE.Scene(), { w, h } = INFO[s], cam = new THREE.OrthographicCamera(-w, w, h, -0.4, 0.1, 100);
      for (const [n, g] of full[k]) sc.add(new THREE.Mesh(g, n === 'leaf' ? ml : mb));
      cam.position.set(0, 0, 50);
      rt.viewport.set(k * W, 0, W, H); rt.scissor.set(k * W, 0, W, H); rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(sc, cam);
    });
    rt.scissorTest = false; rt.viewport.set(0, 0, W * 8, H);
    renderer.setRenderTarget(null);
    renderer.setClearColor(old, oldA);

    const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, alphaToCoverage: this.q.msaa > 0, roughness: 0.9 });
    patch(mat, 'impostor', (s) => {
      s.uniforms.uFar = this.far;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aTree; attribute vec4 aInfo; uniform float uFar; varying vec3 vI;')
        .replace('#include <beginnormal_vertex>', `vec3 toC = normalize(vec3(cameraPosition.x - aTree.x, 0., cameraPosition.z - aTree.z)), rt = vec3(toC.z, 0., -toC.x);
          vec3 objectNormal = normalize(rt * position.x * 1.1 + vec3(0., .35 + position.y * .6, 0.) + toC * .55);`)
        .replace('#include <begin_vertex>', `float dd = length((aTree.xyz - cameraPosition) * vec3(1., .6, 1.));
          float keep = step(uFar - 1., dd) * aTree.w;
          vec3 transformed = aTree.xyz + (rt * position.x * aInfo.x * sign(aInfo.w - .5) + vec3(0., position.y * aInfo.y - .4, 0.)) * keep;
          vI = vec3(aInfo.w, position.y, 0.);`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((aInfo.z + (position.x * .5 + .5) * .98 + .01) / 8., position.y);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vI;')
        .replace('#include <map_fragment>', 'vec4 tx = texture2D(map, vMapUv); diffuseColor.a = tx.a; tx.rgb /= max(tx.a, .08); diffuseColor.rgb = tx.rgb * tx.rgb * mix(vec3(.82, .92, .80), vec3(1.22, 1.10, .92), vI.x) * .98;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nfloat io = mix(.45, 1., vI.y); reflectedLight.indirectDiffuse *= io; reflectedLight.directDiffuse *= mix(.7, 1., io); reflectedLight.indirectSpecular *= .2;');
    });
    const big = new Map<number, Item[]>();
    for (const list of this.cells.values()) for (const it of list) { const id = Math.floor((it.x + 1024) / 256) + Math.floor((it.z + 1024) / 256) * 16; (big.get(id) ?? big.set(id, []).get(id)!).push(it); }
    for (const list of big.values()) {
      const g = new THREE.InstancedBufferGeometry(), t = new Float32Array(list.length * 4), f = new Float32Array(list.length * 4), box = new THREE.Box3();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      list.forEach((it, i) => {
        const o = INFO[SPECIES[it.k]], e = it.m.elements, sc = Math.hypot(e[0], e[1], e[2]);
        t.set([it.x, it.y, it.z, 1], i * 4); f.set([o.w * sc, (o.h + 0.4) * sc, it.k, hash(it.x, it.z, 9)], i * 4);
        box.expandByPoint(_p.set(it.x, it.y, it.z));
      });
      g.setAttribute('aTree', new THREE.InstancedBufferAttribute(t, 4)); g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(f, 4));
      g.instanceCount = list.length;
      g.boundingSphere = box.expandByScalar(16).getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = false;
      this.scene.add(m);
    }
  }
}
const _p = new THREE.Vector3();
