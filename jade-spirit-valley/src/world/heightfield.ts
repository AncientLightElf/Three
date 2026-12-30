import * as THREE from 'three';

export interface Line { x: number[]; z: number[] }
export interface Layout {
  n: number; size: number; hmin: number; hmax: number; sea: number;
  sunSet: [number, number, number];
  sunTop: [number, number, number];
  arc: number[];
  /** river surface height per metre of z, starting at levelZ0 */
  level: number[];
  levelZ0: number;
  fallsZ: number[];
  channels: (Line & { w: number[] })[];
  /** cx, cz, rx, rz, surface y */
  lakes: [number, number, number, number, number][];
  /** x, z, rim radius, lava y */
  volcano: [number, number, number, number];
  springs: Line[];
  pavilion: [number, number, number];
  /** mouth floor x, y, z and heading (atan2(z, x)) into the rock */
  cave: [number, number, number, number];
  /** cx, cz, fence radius, ground y, gate bearing atan2(z, x) */
  village: [number, number, number, number, number];
  /** cx, cz, half width, half depth, ground y */
  town: [number, number, number, number, number];
  /** cx, cz, radius, ground y */
  medieval: [number, number, number, number];
  /** mountain valley floors that collect fog */
  mist: [number, number, number][];
  /** city x, floor y, terrace y, World Tree z */
  elven: [number, number, number, number, number];
  /** Sansui cove: centre x, surface y, z */
  cove: [number, number, number];
  /** tea house x, y, z */
  tea: [number, number, number];
  /** stepped brooks: water line per sample and half width */
  cascades: (Line & { y: number[]; w: number })[];
  /** hiking summit */
  summit: [number, number, number];
  /** name, x, y, z */
  portals: [string, number, number, number][];
  fields: [number, number, number, number][];
  /** cx, cz, half width, half depth, yaw */
  farms: [number, number, number, number, number][];
  canals: Line[];
  /** pavilion, highland, cave ledge, main road, village lane, west field road, medieval east, medieval west */
  paths: Line[];
  /** x, z, heading, water level */
  bridges: [number, number, number, number][];
  spawn: [number, number];
  /** initial camera bearing */
  spawnYaw: number;
}

const bin = async (u: string) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
  return r.arrayBuffer();
};

/** CPU + GPU view of the baked terrain data. */
export class Heightfield {
  readonly n: number;
  readonly half: number;
  readonly cell: number;
  readonly heightTex: THREE.DataTexture;
  readonly shadowTex: THREE.DataArrayTexture;
  readonly maskTex: THREE.DataTexture;
  readonly normalTex: THREE.DataTexture;
  readonly paddyTex: THREE.DataTexture;
  readonly flowTex: THREE.DataTexture;

  private constructor(readonly layout: Layout, readonly h: Float32Array, shadow: Uint8Array, readonly mask: Uint8Array, readonly paddy: Uint8Array, flow: Uint8Array) {
    this.n = layout.n;
    this.half = layout.size / 2;
    this.cell = layout.size / layout.n;
    const n = this.n, m = n / 2;
    this.heightTex = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
    // decode (v/255)² · 224 − 12 m above ground into absolute shadow heights
    const layers = layout.arc.length, sh = new Uint16Array(m * m * layers);
    for (let l = 0, k = 0; l < layers; l++)
      for (let j = 0; j < m; j++)
        for (let i = 0; i < m; i++, k++) {
          const g = (h[2 * j * n + 2 * i] + h[2 * j * n + 2 * i + 1] + h[(2 * j + 1) * n + 2 * i] + h[(2 * j + 1) * n + 2 * i + 1]) / 4;
          sh[k] = THREE.DataUtils.toHalfFloat(g + (shadow[k] / 255) ** 2 * 224 - 12);
        }
    this.shadowTex = new THREE.DataArrayTexture(sh, m, m, layers);
    this.shadowTex.format = THREE.RedFormat;
    this.shadowTex.type = THREE.HalfFloatType;
    this.maskTex = new THREE.DataTexture(mask, m, m);
    this.paddyTex = new THREE.DataTexture(paddy, n, n, THREE.RGFormat);
    this.flowTex = new THREE.DataTexture(flow, m, m);
    const nor = new Uint8Array(n * n * 4);
    const v = new THREE.Vector3();
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0; i < n; i++, k += 4) {
        const at = (a: number, b: number) => h[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))];
        v.set(at(i - 1, j) - at(i + 1, j), 2 * this.cell, at(i, j - 1) - at(i, j + 1)).normalize();
        nor[k] = v.x * 127.5 + 127.5; nor[k + 1] = v.y * 127.5 + 127.5; nor[k + 2] = v.z * 127.5 + 127.5; nor[k + 3] = 255;
      }
    this.normalTex = new THREE.DataTexture(nor, n, n);
    for (const t of [this.shadowTex, this.maskTex, this.normalTex, this.paddyTex, this.flowTex]) {
      t.magFilter = THREE.LinearFilter;
      t.minFilter = t === this.normalTex ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.generateMipmaps = t === this.normalTex;
    }
    for (const t of [this.heightTex, this.shadowTex, this.maskTex, this.normalTex, this.paddyTex, this.flowTex]) t.needsUpdate = true;
  }

  static async load(base: string) {
    const [layout, h16, s16, mask, paddy, flow] = await Promise.all([
      fetch(`${base}/layout.json`).then((r) => r.json() as Promise<Layout>),
      bin(`${base}/height.bin`), bin(`${base}/shadow.bin`), bin(`${base}/mask.bin`), bin(`${base}/farm.bin`), bin(`${base}/flow.bin`),
    ]);
    const q = new Uint16Array(h16), h = new Float32Array(q.length), s = (layout.hmax - layout.hmin) / 65535;
    for (let i = 0; i < q.length; i++) h[i] = q[i] * s + layout.hmin;
    return new Heightfield(layout, h, new Uint8Array(s16), new Uint8Array(mask), new Uint8Array(paddy), new Uint8Array(flow));
  }

  /** Same triangulation-free bilinear lookup the GPU uses. Sample i sits at world -half + i*cell. */
  height(x: number, z: number) {
    const n = this.n, h = this.h;
    const u = Math.min(n - 1.001, Math.max(0, (x + this.half) / this.cell)), v = Math.min(n - 1.001, Math.max(0, (z + this.half) / this.cell));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  }

  /** true when some ground within r of p can be close enough to show detail of that radius */
  within(p: { x: number; y: number; z: number }, r: number) {
    const e = r * 0.6;
    return p.y - Math.max(this.height(p.x, p.z), this.height(p.x - e, p.z), this.height(p.x + e, p.z), this.height(p.x, p.z - e), this.height(p.x, p.z + e)) < r;
  }

  normal(x: number, z: number, out = new THREE.Vector3(), e = this.cell) {
    return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
  }

  slope(x: number, z: number) {
    const e = this.cell;
    return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
  }

  /** 0 path, 1 wetness, 2 forest, 3 sky visibility → 0..1 */
  maskAt(x: number, z: number, channel: 0 | 1 | 2 | 3) {
    const m = this.n / 2;
    const i = Math.min(m - 1, Math.max(0, ((x + this.half) / (2 * this.cell)) | 0)), j = Math.min(m - 1, Math.max(0, ((z + this.half) / (2 * this.cell)) | 0));
    return this.mask[(j * m + i) * 4 + channel] / 255;
  }

  /** 0 = standing water, 1 = tilled soil; both set = irrigation canal */
  farmAt(x: number, z: number, channel: 0 | 1) {
    const n = this.n, i = Math.round((x + this.half) / this.cell), j = Math.round((z + this.half) / this.cell);
    return i < 0 || j < 0 || i >= n || j >= n ? 0 : this.paddy[(j * n + i) * 2 + channel] / 255;
  }

  /** River/lake surface height at a given z. */
  level(z: number) {
    const { level, levelZ0 } = this.layout, t = Math.min(level.length - 1.001, Math.max(0, z - levelZ0)), i = t | 0;
    return level[i] + (level[i + 1] - level[i]) * (t - i);
  }

  /** Water surface height at x,z or -Infinity on dry land. */
  water(x: number, z: number) {
    const h = this.height(x, z);
    if (h < this.layout.sea) return this.layout.sea;
    if (z < this.layout.levelZ0 || z > 905 || x < -720 || x > 540 || this.maskAt(x, z, 1) < 0.05) return -Infinity;
    const l = this.level(z);
    return l > h ? l : -Infinity;
  }
}
