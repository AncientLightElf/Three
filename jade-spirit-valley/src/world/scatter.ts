import * as THREE from 'three';
import { leafShading, SPARSE, TREE_GLSL, WIND_GLSL, type Assets } from '../core/assets';
import type { Quality } from '../core/quality';
import { G, patch } from '../shaders/globals';
import type { Colliders } from './colliders';
import { CITY_TREES } from './elven';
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
  private look = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  count = 0;

  constructor(private scene: THREE.Scene, private hf: Heightfield, private q: Quality, private blocked: (x: number, z: number) => boolean) {
    this.r0 = 24 * q.lod; this.r1 = 118 * q.lod;
    G.uTreeFar.value = this.r1;
  }

  async build(assets: Assets, atlas: THREE.Texture, leaf: THREE.Material, colliders: Colliders, renderer: THREE.WebGLRenderer) {
    const mats: Record<string, THREE.Material> = { bark: assets.materials.bark, leaf };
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
      this.near.push(make(a, 90, true)); this.mid.push(make(b, 420, true)); this.low.push(make(b, 900, false));
    }
    this.plant(colliders);
    this.impostors(renderer, full, atlas, assets.materials.bark);
  }

  private plant(colliders: Colliders) {
    const { hf } = this, step = 5.4 / Math.sqrt(this.q.scatterDensity), n = Math.floor(hf.half * 2 / step), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), s3 = new THREE.Vector3(), p = new THREE.Vector3();
    const { village: v, pavilion: pv, elven: el, cove: cv } = hf.layout;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -hf.half + (i + hash(i, j, 1)) * step, z = -hf.half + (j + hash(i, j, 2)) * step, y = hf.height(x, z);
        if (y < 1.6) continue;
        const forest = hf.maskAt(x, z, 2), path = hf.maskAt(x, z, 0), dice = hash(i, j, 3);
        if (path > 0.15 || hf.farmAt(x, z, 0) + hf.farmAt(x, z, 1) > 0.05) continue;
        const wet = hf.maskAt(x, z, 1), slope = hf.slope(x, z), n1 = vnoise(x * 0.011, z * 0.011), n2 = vnoise(x * 0.03 + 50, z * 0.03);
        const shore = y < 7.5, dv = Math.hypot(x - v[0], z - v[1]);
        let k: Kind | undefined;
        const crag = forest > 0.3 && slope > 0.62 && y > 40, dc = Math.hypot(x - cv[0], z - cv[2]), city = Math.abs(x - 12) < 150 && Math.abs(z + 78) < 80;
        if (wet > 0.15 || slope > (crag ? 1.75 : 1.5)) continue;
        if (city) { if (dice < 0.05) k = dice < 0.012 ? 'maple' : 'broad'; }
        else if (dc < 105) { if (dice < 0.20 && slope < 1.1) k = dice < 0.018 ? 'maple' : dice * 97 % 1 > 0.5 ? 'pine_a' : 'pine_b'; }
        else if (crag) { if (dice < 0.86) k = n2 > 0.35 ? (dice * 7 % 1 > 0.5 ? 'pine_a' : 'pine_b') : 'conifer'; }
        else if (shore) { if (dice < 0.07 + 0.16 * Math.max(0, n2 - 0.55) && y > 2.1) k = 'palm'; }
        else if (dice < forest * 0.86) {
          if (dv > v[2] && dv < v[2] + 40 && n2 > 0.52) k = 'bamboo';
          else if (y > 175 || n1 > 0.63) k = 'conifer';
          else if (n1 > 0.52 && y > 60) k = dice * 7 % 1 > 0.5 ? 'pine_a' : 'pine_b';
          else if (n2 > 0.76) k = dice * 29 % 1 > 0.35 ? 'maple' : 'broad';
          else k = dice * 13 % 1 > 0.22 ? 'broad' : 'conifer';
        } else if (dice > 0.985 && slope < 0.6) k = y > 60 ? (n2 > 0.5 ? 'pine_a' : 'pine_b') : 'broad';
        // young trees fill the forest edge
        const fringe = !k && !city && !shore && dc > 105 && forest > 0.10 && forest < 0.62 && slope < 0.9 && dice > 0.60 && dice < 0.60 + 0.16 * this.q.scatterDensity;
        if (fringe) k = n1 > 0.6 ? 'conifer' : dice * 31 % 1 > 0.85 ? 'maple' : dice * 31 % 1 > 0.35 ? 'broad' : 'conifer';
        if (k && Math.hypot(x - pv[0], z - pv[2]) < 11) k = undefined;
        if (!k || this.blocked(x, z)) continue;
        const sc = (dc < 105 ? 0.62 : crag ? 0.78 : 1) * (0.78 + 0.5 * hash(i, j, 5)) * (y > 230 ? 0.72 : 1) * (fringe ? 0.26 + 0.24 * hash(i, j, 8) : 1), wd = 0.84 + 0.36 * hash(i, j, 6), ht = 0.86 + 0.32 * hash(i, j, 7);
        this.add(k, p.set(x, y - 0.1, z), q.setFromAxisAngle(up, hash(i, j, 4) * 6.283), s.set(sc * wd, sc * ht, sc * wd), colliders);
      }
    // cypress avenues and gallery trees of the elven city
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -154 - i * 9, x = el[0] + s * 13.5; this.add('conifer', p.set(x, hf.height(x, z) - 0.2, z), q.setFromAxisAngle(up, i), s3.set(0.36, 0.62, 0.36), colliders); }
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) * 0.5236, x = Math.cos(a) * 24, z = -92 + Math.sin(a) * 24; if (Math.abs(x) > 8) this.add('conifer', p.set(x, hf.height(x, z) - 0.2, z), q.setFromAxisAngle(up, i), s3.set(0.3, 0.44, 0.3), colliders); }
    for (const [x, z, sc] of CITY_TREES) this.add('broad', p.set(x, hf.height(x, z) - 0.6, z), q.setFromAxisAngle(up, x), s.setScalar(sc), colliders);
    // composed pines around the pavilion terrace
    for (const [dx, dz, r, sc] of [[-10.5, 7, 0.4, 1.0], [11, -9, 2.6, 1.15], [-9, -10.5, 5.2, 0.9], [13, 6.5, 1.4, 0.85]]) {
      const x = pv[0] + dx, z = pv[2] + dz;
      this.add(dx < 0 ? 'pine_b' : 'pine_a', p.set(x, hf.height(x, z) - 0.15, z), q.setFromAxisAngle(up, r), s.setScalar(sc), colliders);
    }
  }

  private add(kind: Kind, p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3, colliders: Colliders) {
    const k = SPECIES.indexOf(kind), key = this.key(p.x, p.z), it: Item = { k, x: p.x, y: p.y, z: p.z, m: new THREE.Matrix4().compose(p, q, s) };
    (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(it);
    colliders.addTrunk(p.x, p.z, p.y, INFO[kind].trunk * s.x, INFO[kind].h * s.x * 0.7, 'tree');
    this.count++;
  }

  private key = (x: number, z: number) => (Math.floor((z + 2048) / CELL) << 8) + Math.floor((x + 2048) / CELL);

  /** Refill instance buffers from the 32 m chunks that can be seen or can cast a shadow into view. */
  update(camera: THREE.Camera) {
    const cam = camera.position, dir = camera.getWorldDirection(_d);
    if (this.last.distanceToSquared(cam) < 9 && this.look.dot(dir) > 0.997) return;
    this.last.copy(cam); this.look.copy(dir);
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, _i.copy(camera.matrixWorld).invert()));
    const n = SPECIES.map(() => [0, 0, 0]), { r0, r1 } = this, c = Math.ceil(r1 / CELL), rs = this.q.shadowRadius * 0.6, sets = [this.near, this.mid, this.low];
    for (let b = -c; b <= c; b++)
      for (let a = -c; a <= c; a++) {
        const list = this.cells.get(this.key(cam.x + a * CELL, cam.z + b * CELL));
        if (!list) continue;
        const f = list[0], cx = (Math.floor((f.x + 2048) / CELL) + 0.5) * CELL - 2048, cz = (Math.floor((f.z + 2048) / CELL) + 0.5) * CELL - 2048, near = Math.hypot(cx - cam.x, cz - cam.z);
        if (near - CELL > r1) continue;
        // slack covers the rotation allowed before the next refill
        if (near > 40 && !this.frustum.intersectsSphere(_s.set(_p.set(cx, f.y + 6, cz), 36 + near * 0.09))) continue;
        for (const it of list) {
          const d = Math.hypot(it.x - cam.x, it.z - cam.z, (it.y - cam.y) * 0.6);
          if (d > r1 + 3) continue;
          let l = d < r0 ? 0 : d < rs ? 1 : 2;
          while (l < 2 && n[it.k][l] >= sets[l][it.k][0].instanceMatrix.count) l++;
          const set = sets[l][it.k];
          if (n[it.k][l] >= set[0].instanceMatrix.count) continue;
          const i = n[it.k][l]++;
          for (const m of set) m.setMatrixAt(i, it.m);
        }
      }
    [this.near, this.mid, this.low].forEach((sets, l) => sets.forEach((set, k) => set.forEach((m) => {
      m.count = n[k][l];
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true;
    })));
  }

  /**
   * Render every species from the side, dense crown in the lower row and sparse crown in the upper one, into albedo and normal + occlusion
   * sheets. Colours are flooded outwards before mipmapping so silhouettes never blend with empty black texels.
   */
  private impostors(renderer: THREE.WebGLRenderer, full: Map<string, THREE.BufferGeometry>[], atlas: THREE.Texture, bark: THREE.MeshStandardMaterial) {
    const W = this.q.impostor, H = W * 2, size = [W * 8, H * 2] as const;
    const sheet = (mips: boolean) => new THREE.WebGLRenderTarget(...size, { generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: mips ? THREE.LinearFilter : THREE.NearestFilter, depthBuffer: !mips, anisotropy: mips ? 4 : 1 });
    const bakeNormal = { value: 0 }, keep = { value: 1 };
    const mk = (map: THREE.Texture, leaf: boolean, tint: THREE.Color) => new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { t: { value: map }, uN: bakeNormal, uKeep: keep, tint: { value: tint } },
      vertexShader: `attribute vec4 color; uniform float uKeep; varying vec2 u; varying vec3 n; varying vec2 o; void main(){ u = uv; n = normal; o = color.rb; gl_Position = projectionMatrix * modelViewMatrix * vec4(position${leaf ? ' * step(color.b, uKeep)' : ''}, 1.); }`,
      fragmentShader: `uniform sampler2D t; uniform vec3 tint; uniform float uN; varying vec2 u; varying vec3 n; varying vec2 o; void main(){ vec4 c = texture2D(t, u);
        ${leaf ? 'if (c.a < .35) discard; c.rgb *= .80 + .36 * o.y;' : ''} gl_FragColor = uN > .5 ? vec4(normalize(n) * .5 + .5, ${leaf ? 'o.x' : 'max(o.x * .8, .3)'}) : vec4(max(sqrt(c.rgb * tint), .02), 1.); }`,
    });
    const ml = mk(atlas, true, new THREE.Color(1, 1, 1)), mb = mk(bark.map!, false, bark.color), old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    const flood = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: null as THREE.Texture | null }, s: { value: 1 } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy * 2., 0., 1.); }',
      fragmentShader: `uniform sampler2D t; uniform int s; void main(){ ivec2 p = ivec2(gl_FragCoord.xy), cell = ivec2(${W}, ${H}), c = p / cell; vec4 v = texelFetch(t, p, 0);
        if (v.r + v.g + v.b < .01 && s > 0) { vec4 a = vec4(0.); float w = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = p + ivec2(x, y) * s; if (q.x < 0 || q.y < 0 || q / cell != c) continue; vec4 k = texelFetch(t, q, 0); if (k.r + k.g + k.b > .01) { a += k; w += 1.; } } if (w > 0.) v = vec4(a.rgb / w, 0.); }
        gl_FragColor = v; }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flood), fs = new THREE.Scene().add(quad), fc = new THREE.Camera();
    quad.frustumCulled = false;
    renderer.setClearColor(0x000000, 0);
    const bake = (normal: number) => {
      let a = sheet(false), b = sheet(false);
      bakeNormal.value = normal;
      renderer.setRenderTarget(a); renderer.clear();
      for (let row = 0; row < 2; row++) SPECIES.forEach((s, k) => {
        const sc = new THREE.Scene(), { w, h } = INFO[s], cam = new THREE.OrthographicCamera(-w, w, h, -0.4, 0.1, 100);
        for (const [n, g] of full[k]) sc.add(new THREE.Mesh(g, n === 'leaf' ? ml : mb));
        keep.value = row ? SPARSE : 1;
        cam.position.set(0, 0, 50);
        a.viewport.set(k * W, row * H, W, H); a.scissor.copy(a.viewport); a.scissorTest = true;
        renderer.setRenderTarget(a); renderer.render(sc, cam);
      });
      a.scissorTest = false; a.viewport.set(0, 0, ...size);
      for (const s of [1, 2, 4, 8, 16, 32, 64]) { flood.uniforms.t.value = a.texture; flood.uniforms.s.value = s; renderer.setRenderTarget(b); renderer.render(fs, fc); [a, b] = [b, a]; }
      const out = sheet(true);
      flood.uniforms.t.value = a.texture; flood.uniforms.s.value = 0;
      renderer.setRenderTarget(out); renderer.render(fs, fc);
      a.dispose(); b.dispose();
      return out.texture;
    };
    const albedo = bake(0), normals = bake(1);
    renderer.setRenderTarget(null);
    renderer.setClearColor(old, oldA);

    const mat = new THREE.MeshStandardMaterial({ map: albedo, alphaTest: 0.4, alphaToCoverage: this.q.msaa > 0, roughness: 0.72 });
    patch(mat, 'impostor', (s) => {
      s.uniforms.uWind = G.uWind; s.uniforms.uFar = G.uTreeFar; s.uniforms.uNrm = { value: normals };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aTree; attribute vec4 aInfo; uniform float uFar, uTime; varying vec4 vI; varying float vDith;\n${WIND_GLSL}\n${TREE_GLSL}`)
        .replace('#include <beginnormal_vertex>', `vec3 toC = normalize(vec3(cameraPosition.x - aTree.x, 0., cameraPosition.z - aTree.z)), rt = vec3(toC.z, 0., -toC.x);
          float flip = sign(aInfo.w - .5); vec3 objectNormal = toC;`)
        .replace('#include <begin_vertex>', `float dd = length((aTree.xyz - cameraPosition) * vec3(1., .6, 1.));
          float keep = step(uFar - 14., dd) * aTree.w; vDith = smoothstep(uFar - 14., uFar, dd); vec3 sw = jadeWind(aTree.xyz + vec3(0., aInfo.y, 0.), 1.) * position.y * position.y * 1.2 * keep;
          vec3 transformed = aTree.xyz + (rt * position.x * aInfo.x * flip + vec3(0., position.y * aInfo.y - .4, 0.)) * keep + sw;
          vI = vec4(treeHue(aTree.xz), rt.xz * flip, flip);`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((aInfo.z + (position.x * .5 + .5) * .98 + .01) / 8., (position.y * .995 + .0025 + treeSparse(aTree.xz)) * .5);');
      s.fragmentShader = leafShading(s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec4 vI; varying float vDith; uniform sampler2D uNrm;\n${TREE_GLSL}`)
        .replace('#include <map_fragment>', `if (vDith < 1. && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) >= vDith) discard;
          vec4 tx = texture2D(map, vMapUv), nx = texture2D(uNrm, vMapUv); vec2 lod = fwidth(vMapUv) * vec2(${size.join('., ')}.);
          diffuseColor.a = tx.a * (1. + .22 * max(log2(max(lod.x, lod.y)), 0.)); diffuseColor.rgb = tx.rgb * tx.rgb * treeTint(vI.x); float leafOcc = nx.a;`))
        .replace('vec3 normal = normalize(vNormal);', 'vec3 bn = nx.xyz * 2. - 1., rtw = vec3(vI.y, 0., vI.z), normal = normalize((viewMatrix * vec4(rtw * bn.x + vec3(0., bn.y, 0.) + vec3(-rtw.z, 0., rtw.x) * vI.w * bn.z, 0.)).xyz);');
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
        const o = INFO[SPECIES[it.k]], e = it.m.elements, sw = Math.hypot(e[0], e[1], e[2]), sh = Math.hypot(e[4], e[5], e[6]);
        t.set([it.x, it.y, it.z, 1], i * 4); f.set([o.w * sw, (o.h + 0.4) * sh, it.k, hash(it.x, it.z, 9)], i * 4);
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
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _s = new THREE.Sphere();
