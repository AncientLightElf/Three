import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { G, patch } from '../shaders/globals';

const BASE = `${import.meta.env.BASE_URL}assets`;

/** metres covered by one repeat, wood grain runs along U in the source image */
const PBR: Record<string, { size: number; turn?: boolean; tint?: number }> = {
  wood: { size: 1.5, turn: true }, woodDark: { size: 1.5, turn: true }, plaster: { size: 3 }, roof: { size: 2.2 }, roofRed: { size: 2.6 },
  stone: { size: 2.6 }, thatch: { size: 2 }, bark: { size: 1.4 },
};

export class Assets {
  readonly missing: string[] = [];
  readonly materials: Record<string, THREE.MeshStandardMaterial> = {};
  private gltf = new GLTFLoader();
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
      const [d, n, a] = await Promise.all(['diff', 'nor', 'arm'].map((k) => this.image(`${this.textureBase}/${name}_${k}.webp`)));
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
      this.materials[name] = new THREE.MeshStandardMaterial({ name, map: tex(d, true), normalMap: tex(n), aoMap: arm, roughnessMap: arm, roughness: 1, metalness: 0 });
    }));
    const flat = (name: string, o: THREE.MeshStandardMaterialParameters) => (this.materials[name] = new THREE.MeshStandardMaterial({ name, ...o }));
    flat('gold', { color: 0xc9973f, metalness: 0.9, roughness: 0.36 });
    flat('iron', { color: 0x3a3b3e, metalness: 0.75, roughness: 0.55 });
    flat('cloth', { color: 0x7d1c1a, roughness: 0.9 });
    flat('canvas', { color: 0xd9cdb0, roughness: 0.95 });
    const lamp = (name: string, color: string, emissive: string, day: string, night: string) => {
      const m = flat(name, { color, emissive, roughness: 0.6 });
      patch(m, `lamp-${name}`, (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance *= mix(${day}, ${night}, smoothstep(.02, .6, uNight + jadeCave(vJadeW)));`);
      });
    };
    lamp('paper', '#b98d55', '#ff9a40', '.10', '2.6');
    lamp('glow', '#2a7f86', '#35e6ff', '1.2', '3.4');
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
  float g = sin(dot(w.xz, uWind.xy) * .09 - uTime * 1.1) * .5 + .5;
  float f = sin(uTime * 2.7 + w.x * .9 + w.z * .7) * .35 + sin(uTime * 5.1 + w.x * 2.3 + w.y * 1.7) * .16;
  return vec3(uWind.x, -.12, uWind.y) * (g * .55 + f * .45) * k * uWind.z * .30;
}`;

export function foliageMaterial(map: THREE.Texture, msaa: boolean) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: msaa ? 0.28 : 0.42, alphaToCoverage: msaa, side: THREE.DoubleSide, roughness: 0.72 });
  return patch(m, `foliage${msaa}`, (s) => {
    s.uniforms.uWind = G.uWind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 color; varying vec3 vLeaf; uniform float uTime;\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeaf = vec3(color.r, color.b, 0.);
        #ifdef USE_INSTANCING
          vec3 anchor = (instanceMatrix * vec4(transformed, 1.)).xyz; vLeaf.z = fract(instanceMatrix[3].x * 3.17 + instanceMatrix[3].z * 1.71);
          transformed += transpose(mat3(instanceMatrix)) * jadeWind(anchor, color.g);
        #endif`);
    s.fragmentShader = leafShading(s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(vec3(.82, .92, .80), vec3(1.22, 1.10, .92), vLeaf.z) * (.80 + .36 * vLeaf.y);
        float leafOcc = vLeaf.x;`));
  }) as THREE.MeshStandardMaterial;
}

/** unflipped soft normals, canopy occlusion and light transmitted through leaves; needs `leafOcc` */
export const leafShading = (f: string) => f
  .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
  .replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
    reflectedLight.indirectDiffuse *= leafOcc; reflectedLight.directDiffuse *= mix(.45, 1., leafOcc); reflectedLight.indirectSpecular *= .25 * leafOcc; reflectedLight.directSpecular *= .35;
    #if NUM_DIR_LIGHTS > 0
    { vec3 vd = normalize(vViewPosition), ld = directionalLights[0].direction; float back = pow(max(dot(-vd, ld), 0.), 3.) * .9 + max(dot(-normal, ld), 0.) * .35;
      reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, .45) * directionalLights[0].color * back * leafOcc * jadeSun(vJadeW) * .42; }
    #endif`);
