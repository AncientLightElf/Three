import * as THREE from 'three';
import { NOISE_GLSL, patch } from '../shaders/globals';

/** layer order in the texture arrays; metres per tile */
export const LAYERS = { grass: 3.2, forest: 3.6, rock: 7.5, gravel: 3.4, path: 3.2, sand: 3.0, soil: 2.6, cobble: 3.4 } as const;
type Layer = keyof typeof LAYERS;
const NAMES = Object.keys(LAYERS) as Layer[];

export interface SurfaceSet {
  uniforms: Record<string, THREE.IUniform>;
  glsl: string;
  size: number;
}

/** albedo of open ground shared by the terrain and by grass roots: `g` and `f` are grass and forest floor samples */
export const GROUND_GLSL = /* glsl */ `
vec3 grassGround(vec3 g, float macro){ return g * mix(vec3(.80, .92, .66), vec3(1.18, 1.10, .82), macro); }
vec3 forestGround(vec3 f, vec3 lit, float k){ return mix(f * vec3(.66, .74, .56), lit * vec3(.50, .60, .42), k); }
float forestShare(float mask, float macro){ return smoothstep(.25, .7, mask + (macro - .5) * .5); }`;

/** colour+height array and normal.xy+rough+ao array → 2 samplers for all ground materials. */
export async function loadSurfaces(base: string, load: (url: string) => Promise<HTMLImageElement>, size: number, aniso: number): Promise<SurfaceSet> {
  const cv = new OffscreenCanvas(size, size), cx = cv.getContext('2d', { willReadFrequently: true })!;
  const px = size * size * 4;
  const col = new Uint8Array(px * NAMES.length), nra = new Uint8Array(px * NAMES.length);
  const read = (img: HTMLImageElement) => { cx.drawImage(img, 0, 0, size, size); return cx.getImageData(0, 0, size, size).data; };
  await Promise.all(NAMES.map(async (name, i) => {
    const [d, n, a] = await Promise.all(['diff', 'nor', 'arm'].map((k) => load(`${base}/${name}_${k}.webp`)));
    const D = read(d), N = read(n), A = read(a), o = px * i;
    for (let k = 0; k < px; k += 4) {
      col[o + k] = D[k]; col[o + k + 1] = D[k + 1]; col[o + k + 2] = D[k + 2]; col[o + k + 3] = A[k + 2];
      nra[o + k] = N[k]; nra[o + k + 1] = N[k + 1]; nra[o + k + 2] = A[k + 1]; nra[o + k + 3] = A[k];
    }
  }));
  const tex = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d, size, size, NAMES.length);
    t.format = THREE.RGBAFormat;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  const scales = NAMES.map((n) => `${(1 / LAYERS[n]).toFixed(4)}`);
  const glsl = /* glsl */ `
    precision highp sampler2DArray;
    uniform sampler2DArray uSurfCol, uSurfNra;
    ${NAMES.map((n, i) => `#define L_${n.toUpperCase()} ${i}`).join('\n')}
    const float surfScale[${NAMES.length}] = float[](${scales.join(',')});
    struct Surf { vec3 col; float h; vec3 n; float rough; float ao; };
    void surfTap(int l, vec2 uv, float far, out vec4 c, out vec4 n){
      vec3 a = vec3(uv, float(l)), b = vec3(uv.yx * .237 + .31, float(l));
      float soft = far * (l == L_ROCK ? 2.6 : 1.1); // calmer texture in the distance
      c = mix(texture(uSurfCol, a, soft), texture(uSurfCol, b, soft), mix(.28, .72, far));
      n = mix(texture(uSurfNra, a, soft), texture(uSurfNra, b, soft), mix(.2, .72, far));
    }
    Surf surfTop(int l, vec3 p, vec3 N, float dist){
      vec4 c, n; surfTap(l, p.xz * surfScale[l], smoothstep(12., 70., dist), c, n);
      vec2 t = (n.xy * 2. - 1.) * mix(1.15, .6, smoothstep(20., 200., dist));
      return Surf(c.rgb, c.a, normalize(vec3(N.x + t.x, N.y, N.z - t.y)), n.z, n.w);
    }
    Surf surfTri(int l, vec3 p, vec3 N, float dist){
      vec3 w = pow(abs(N), vec3(5.)); w /= w.x + w.y + w.z;
      float s = surfScale[l], far = smoothstep(25., 220., dist);
      vec4 cx, cy, cz, nx, ny, nz;
      surfTap(l, p.zy * s, far, cx, nx); surfTap(l, p.xz * s, far, cy, ny); surfTap(l, p.xy * s, far, cz, nz);
      vec2 tx = nx.xy * 2. - 1., ty = ny.xy * 2. - 1., tz = nz.xy * 2. - 1.;
      vec3 d = w.x * vec3(0., tx.y, tx.x) + w.y * vec3(ty.x, 0., -ty.y) + w.z * vec3(tz.x, tz.y, 0.);
      vec4 c = cx * w.x + cy * w.y + cz * w.z, n = nx * w.x + ny * w.y + nz * w.z;
      return Surf(c.rgb, c.a, normalize(N + d * 1.35), n.z, n.w);
    }
    Surf surfMix(Surf a, Surf b, float t){
      float k = smoothstep(0., 1., clamp(t * 1.9 - .45 + (b.h - a.h) * .8 * (1. - abs(t * 2. - 1.)), 0., 1.));
      return Surf(mix(a.col, b.col, k), mix(a.h, b.h, k), normalize(mix(a.n, b.n, k)), mix(a.rough, b.rough, k), mix(a.ao, b.ao, k));
    }`;
  return { size, glsl, uniforms: { uSurfCol: { value: tex(col, true) }, uSurfNra: { value: tex(nra, false) } } };
}

export interface RockOptions { moss?: number; wet?: number; scale?: number; side?: THREE.Side; tint?: THREE.ColorRepresentation }

/** Triplanar world-space rock with moss on upward faces — used by cliffs, karsts, cave and floating mountains. */
export function rockMaterial(s: SurfaceSet, o: RockOptions = {}) {
  const mat = new THREE.MeshStandardMaterial({ side: o.side ?? THREE.FrontSide });
  const key = `rock${o.moss ?? 0.6}|${o.wet ?? 0}|${o.scale ?? 1}|${o.side ?? 0}|${o.tint ?? ''}`;
  return patch(mat, key, (sh) => {
    Object.assign(sh.uniforms, s.uniforms, { uTint: { value: new THREE.Color(o.tint ?? 0xffffff) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        mat3 jm = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          jm = jm * mat3(instanceMatrix);
        #endif
        vWN = normalize(jm * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWN; uniform vec3 uTint;\n${NOISE_GLSL}\n${s.glsl}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 tN = normalize(vWN) * (gl_FrontFacing ? 1. : -1.);
        float dist = length(vJadeW - cameraPosition);
        Surf S = surfTri(L_ROCK, vJadeW * ${(o.scale ?? 1).toFixed(3)}, tN, dist);
        float macro = jFbm(vJadeW.xz * .05 + vJadeW.y * .03);
        S.col *= uTint * (.78 + .44 * macro);
        float m = smoothstep(.35, .75, S.n.y * .7 + tN.y * .45 + (macro - .5) * .9 - ${(1 - (o.moss ?? 0.6)).toFixed(3)} * .8);
        Surf M = surfTop(L_FOREST, vJadeW * 1.6, tN, dist); M.col *= vec3(.62, .84, .42);
        S = surfMix(S, M, m * step(.001, ${(o.moss ?? 0.6).toFixed(3)}));
        S.rough *= ${(1 - 0.5 * (o.wet ?? 0)).toFixed(3)}; S.col *= ${(1 - 0.35 * (o.wet ?? 0)).toFixed(3)};
        diffuseColor.rgb = S.col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = S.rough;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize((viewMatrix * vec4(S.n, 0.)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= S.ao; reflectedLight.directDiffuse *= mix(1., S.ao, .4);');
  }) as THREE.MeshStandardMaterial;
}
