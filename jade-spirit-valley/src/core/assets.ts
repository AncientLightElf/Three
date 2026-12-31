import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { G, patch } from '../shaders/globals';

const BASE = `${import.meta.env.BASE_URL}assets`;

/** metres covered by one repeat, wood grain runs along U in the source image */
const PBR: Record<string, { size: number; turn?: boolean; tint?: number; from?: string }> = {
  wood: { size: 1.5, turn: true }, woodDark: { size: 1.5, turn: true }, plaster: { size: 3 }, roof: { size: 2.2 }, roofRed: { size: 2.6 },
  stone: { size: 2.6 }, thatch: { size: 2 }, bark: { size: 1.4 }, paving: { size: 3.6, from: 'path', tint: 0xb9ac98 },
};

export class Assets {
  readonly missing: string[] = [];
  readonly materials: Record<string, THREE.MeshStandardMaterial> = {};
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private models = new Map<string, Promise<GLTF>>();
  private done = 0;
  private total = 0;

  constructor(private anisotropy: number, private onProgress: (f: number) => void) {}

  private async track<T>(url: string, p: Promise<T>): Promise<T> {
    this.total++;
    try { return await p; } catch (e) { this.missing.push(url); throw e; } finally { this.onProgress(++this.done / this.total); }
  }

  image = (url: string) => this.track(url, new THREE.ImageLoader().loadAsync(url));
  get textureBase() { return `${BASE}/textures`; }
  heroBase(name: string) { return `${BASE}/heroes/${name}/${name}_`; }
  get terrainBase() { return `${BASE}/terrain`; }

  model(path: string) {
    let m = this.models.get(path);
    if (!m) this.models.set(path, (m = this.track(path, this.gltf.loadAsync(`${BASE}/${path}.glb`))));
    return m;
  }

  /** name → geometry per material, in model space */
  async parts(path: string) {
    const out = new Map<string, THREE.BufferGeometry>();
    const { scene } = await this.model(path);
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) out.set((o.material as THREE.Material).name, (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
    });
    return out;
  }

  async loadMaterials() {
    await Promise.all(Object.entries(PBR).map(async ([name, p]) => {
      const [d, n, a] = await Promise.all(['diff', 'nor', 'arm'].map((k) => this.image(`${this.textureBase}/${p.from ?? name}_${k}.webp`)));
      const tex = (img: HTMLImageElement, srgb = false) => {
        const t = new THREE.Texture(img);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.setScalar(1 / p.size);
        if (p.turn) t.rotation = Math.PI / 2;
        t.anisotropy = this.anisotropy;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        return t;
      };
      const arm = tex(a);
      this.materials[name] = new THREE.MeshStandardMaterial({ name, color: p.tint ?? 0xffffff, map: tex(d, true), normalMap: tex(n), aoMap: arm, roughnessMap: arm, roughness: 1, metalness: 0 });
    }));
    const flat = (name: string, o: THREE.MeshStandardMaterialParameters) => (this.materials[name] = new THREE.MeshStandardMaterial({ name, ...o }));
    flat('gold', { color: 0xc9973f, metalness: 0.9, roughness: 0.36 });
    flat('iron', { color: 0x3a3b3e, metalness: 0.75, roughness: 0.55 });
    flat('cloth', { color: 0x7d1c1a, roughness: 0.9 });
    flat('banner', { color: 0x12402a, roughness: 0.85, side: THREE.DoubleSide });
    flat('canvas', { color: 0xd9cdb0, roughness: 0.95 });
    const lamp = (name: string, color: string, emissive: string, day: string, night: string) => {
      const m = flat(name, { color, emissive, roughness: 0.6 });
      patch(m, `lamp-${name}`, (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance *= mix(${day}, ${night}, smoothstep(.02, .6, uNight + jadeCave(vJadeW)));`);
      });
    };
    lamp('paper', '#b98d55', '#ff9a40', '.10', '2.6');
    lamp('glow_warm', '#e8b26a', '#ffab4e', '.55', '3.2');
    this.stainedGlass();
    lamp('glow', '#2a7f86', '#35e6ff', '1.2', '3.4');
  }

  /** leaded window: a tree of green and amber panes, lit from behind */
  private stainedGlass() {
    const cv = new OffscreenCanvas(256, 512), c = cv.getContext('2d')!, r = (i: number) => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };
    c.fillStyle = '#9fc4bb'; c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 260; i++) { const x = r(i) * 256, y = r(i + 0.5) * 512, s = 14 + r(i + 0.2) * 22; c.beginPath(); for (let k = 0; k < 5; k++) c.lineTo(x + Math.cos(k * 1.257 + r(i)) * s, y + Math.sin(k * 1.257 + r(i)) * s); c.closePath(); c.fillStyle = ['#8fb8b4', '#b9cfae', '#d8cf9a', '#7fa9b5', '#c6ddd2'][i % 5]; c.fill(); c.strokeStyle = '#2a2418'; c.lineWidth = 1.5; c.stroke(); }
    for (let i = 0; i < 90; i++) { const s = i % 2 ? 1 : -1, t = r(i + 7), y = 60 + 360 * t, x = 128 + s * (12 + 92 * Math.sin(Math.PI * t) * r(i + 3)); c.save(); c.translate(x, y); c.rotate(s * (0.5 + r(i) * 0.6)); c.beginPath(); c.ellipse(0, 0, 8, 25, 0, 0, 6.3); c.fillStyle = ['#2f7d43', '#5da04a', '#1f6a4e', '#c9a23e'][i % 4]; c.fill(); c.strokeStyle = '#2a2418'; c.lineWidth = 2; c.stroke(); c.restore(); }
    const t = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.anisotropy;
    this.materials.stained = new THREE.MeshStandardMaterial({ name: 'stained', map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.25, side: THREE.DoubleSide });
  }

  /** large-scale cliff relief: rg = normal, b = cavity */
  async cliff() {
    const t = new THREE.Texture(await this.image(`${this.textureBase}/cliff.webp`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.anisotropy; t.needsUpdate = true;
    return t;
  }

  /** foliage atlas with colour preserved under transparent texels */
  async foliageAtlas() {
    const [d, a] = await Promise.all(['diff', 'alpha'].map((k) => this.image(`${this.textureBase}/foliage_${k}.webp`)));
    const w = d.width, cv = new OffscreenCanvas(w, w), cx = cv.getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(d, 0, 0);
    const out = new Uint8Array(cx.getImageData(0, 0, w, w).data);
    cx.drawImage(a, 0, 0);
    const al = cx.getImageData(0, 0, w, w).data;
    for (let i = 0; i < out.length; i += 4) out[i + 3] = al[i];
    const t = new THREE.DataTexture(out, w, w, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = this.anisotropy;
    t.needsUpdate = true;
    return t;
  }
}

/** Wind sway shared by trees, plants and grass. Expects `sway` (0..1) and world anchor. */
export const WIND_GLSL = /* glsl */ `
uniform vec3 uWind;
vec3 jadeWind(vec3 w, float k){
  float along = dot(w.xz, uWind.xy), side = dot(w.xz, vec2(-uWind.y, uWind.x));
  float gust = smoothstep(-.35, 1., sin(along * .060 - uTime * 1.05 + sin(side * .035) * 1.6) * .65 + sin(along * .021 - uTime * .42 + side * .013) * .55);
  float bob = sin(uTime * 1.7 + along * .35 + side * .21), flut = sin(uTime * 4.3 + w.x * 1.9 + w.y * 2.3) * .5 + sin(uTime * 6.1 + w.z * 2.7 + w.y * 1.3) * .5;
  vec3 dir = vec3(uWind.x, -.16, uWind.y), cr = vec3(-uWind.y, .25, uWind.x);
  return (dir * (gust * .80 + bob * (.10 + .16 * gust)) + cr * flut * (.05 + .13 * gust)) * k * uWind.z * .42;
}`;

/** per-tree variation shared by every detail level: hue and crown density from the trunk position */
export const TREE_GLSL = /* glsl */ `
float treeHue(vec2 p){ return fract(p.x * .317 + p.y * .171); }
float treeSparse(vec2 p){ return step(.58, fract(p.x * .131 + p.y * .223)); }
vec3 treeTint(float h){ return h < .5 ? mix(vec3(.68, .84, .82), vec3(.94, .98, .88), h * 2.) : mix(vec3(.94, .98, .88), vec3(1.20, 1.06, .78), h * 2. - 1.); }`;
/** share of leaf cards kept by sparse crowns */
export const SPARSE = 0.68;

export function foliageMaterial(map: THREE.Texture, msaa: boolean) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: msaa ? 0.28 : 0.42, alphaToCoverage: msaa, side: THREE.DoubleSide, roughness: 0.72 });
  return patch(m, `foliage${msaa}`, (s) => {
    s.uniforms.uWind = G.uWind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 color; varying vec3 vLeaf; varying float vFade; uniform float uTime, uTreeFar;\n${WIND_GLSL}\n${TREE_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeaf = vec3(color.r, color.b, 0.);
        #ifdef USE_INSTANCING
          vFade = smoothstep(uTreeFar - 14., uTreeFar, length((instanceMatrix[3].xyz - cameraPosition) * vec3(1., .6, 1.))) * step(length(instanceMatrix[0].xyz), 4.);
          vec3 anchor = (instanceMatrix * vec4(transformed, 1.)).xyz; vLeaf.z = treeHue(instanceMatrix[3].xz);
          if (color.b > ${SPARSE.toFixed(2)} && treeSparse(instanceMatrix[3].xz) * step(length(instanceMatrix[0].xyz), 4.) > .5) transformed = vec3(0.);
          transformed += transpose(mat3(instanceMatrix)) * jadeWind(anchor, color.g);
        #endif`);
    s.fragmentShader = leafShading(s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLeaf; varying float vFade;\n${TREE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (vFade > 0. && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) < vFade) discard;
        diffuseColor.rgb *= treeTint(vLeaf.z) * (.80 + .36 * vLeaf.y);
        float leafOcc = vLeaf.x;`));
  }) as THREE.MeshStandardMaterial;
}

/** unflipped soft normals, canopy occlusion and light transmitted through leaves; needs `leafOcc` */
export const leafShading = (f: string) => f
  .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  .replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
    reflectedLight.indirectDiffuse *= leafOcc; reflectedLight.directDiffuse *= mix(.5, 1., leafOcc); reflectedLight.indirectSpecular *= .25 * leafOcc; reflectedLight.directSpecular *= .35;
    #if NUM_DIR_LIGHTS > 0
    { vec3 vd = normalize(vViewPosition), ld = directionalLights[0].direction; float back = pow(max(dot(-vd, ld), 0.), 3.) * 1.15 + max(dot(-normal, ld), 0.) * .55;
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.0, .5) * directionalLights[0].color * back * mix(.35, 1., leafOcc) * jadeSun(vJadeW) * .5; }
    #endif`);
