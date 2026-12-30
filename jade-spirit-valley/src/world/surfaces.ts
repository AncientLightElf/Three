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
    /** two sharp samples picked by a slow noise index, each with its own offset and rotation: no visible repeats, no averaging blur */
    struct Tap { vec2 oa, ob; mat2 ra, rb; float t; };
    Tap surfK; vec3 surfDx, surfDy; // one cell lookup and one set of derivatives per fragment
    void surfInit(vec3 p){
      vec2 u = p.xz * .30 + p.y * .11; float l = (jNoise(u * .21) * .62 + jNoise(u * .67 + 11.) * .38) * 9., i = floor(l); vec2 a = vec2(i, i + 1.) * 2.4;
      surfK = Tap(fract(sin(vec2(3., 7.) * (i + 1.)) * 43.7), fract(sin(vec2(3., 7.) * (i + 2.)) * 43.7), mat2(cos(a.x), sin(a.x), -sin(a.x), cos(a.x)), mat2(cos(a.y), sin(a.y), -sin(a.y), cos(a.y)), smoothstep(.30, .70, l - i));
      surfDx = dFdx(p); surfDy = dFdy(p);
    }
    void surfTap(int l, Tap k, vec2 uv, vec2 dx, vec2 dy, out vec4 c, out vec4 n){
      c = n = vec4(0.);
      if (k.t < 1.) { vec3 q = vec3(k.ra * uv + k.oa, float(l)); vec2 x = k.ra * dx, y = k.ra * dy; c = textureGrad(uSurfCol, q, x, y); n = textureGrad(uSurfNra, q, x, y); n.xy = (n.xy * 2. - 1.) * k.ra; }
      if (k.t > 0.) { vec3 q = vec3(k.rb * uv + k.ob, float(l)); vec2 x = k.rb * dx, y = k.rb * dy; vec4 cb = textureGrad(uSurfCol, q, x, y), nb = textureGrad(uSurfNra, q, x, y); nb.xy = (nb.xy * 2. - 1.) * k.rb;
        float t = k.t < 1. ? clamp(k.t + (cb.a - c.a) * .8 * k.t * (1. - k.t) * 4., 0., 1.) : 1.; c = mix(c, cb, t); n = mix(n, nb, t); }
    }
    /** z is a zoom factor on top of the layer's own scale */
    Surf surfTop(int l, vec3 p, vec3 N, float dist, float z){
      float s = surfScale[l] * z, soft = s * exp2(smoothstep(20., 90., dist) * 1.1); vec4 c, n;
      surfTap(l, surfK, p.xz * s, surfDx.xz * soft, surfDy.xz * soft, c, n);
      vec2 t = n.xy * mix(1.35, .6, smoothstep(20., 200., dist));
      return Surf(c.rgb, c.a, normalize(vec3(N.x + t.x, N.y, N.z - t.y)), n.z, n.w);
    }
    Surf surfTop(int l, vec3 p, vec3 N, float dist){ return surfTop(l, p, N, dist, 1.); }
    Surf surfTri(int l, vec3 p, vec3 N, float dist, float z){
      vec3 w = pow(abs(N), vec3(6.)); w /= w.x + w.y + w.z; w = max(w - .12, 0.); w /= w.x + w.y + w.z;
      float s = surfScale[l] * z, soft = s * exp2(smoothstep(25., 220., dist) * 2.2); vec3 q = p * s, dx = surfDx * soft, dy = surfDy * soft;
      Tap k = surfK; k.ra = mat2(1.); k.rb = mat2(1.);
      vec4 c = vec4(0.), n = vec4(0.), a, b; vec3 d = vec3(0.);
      if (w.x > 0.) { surfTap(l, k, q.zy, dx.zy, dy.zy, a, b); c += a * w.x; n += b * w.x; d += w.x * vec3(0., b.y, b.x); }
      if (w.y > 0.) { surfTap(l, k, q.xz, dx.xz, dy.xz, a, b); c += a * w.y; n += b * w.y; d += w.y * vec3(b.x, 0., -b.y); }
      if (w.z > 0.) { surfTap(l, k, q.xy, dx.xy, dy.xy, a, b); c += a * w.z; n += b * w.z; d += w.z * vec3(b.x, b.y, 0.); }
      return Surf(c.rgb, c.a, normalize(N + d * 1.45), n.z, n.w);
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
        surfInit(vJadeW); Surf S = surfTri(L_ROCK, vJadeW, tN, dist, ${(o.scale ?? 1).toFixed(3)});
        float macro = jFbm(vJadeW.xz * .05 + vJadeW.y * .03);
        S.col *= uTint * (.78 + .44 * macro);
        float m = smoothstep(.35, .75, S.n.y * .7 + tN.y * .45 + (macro - .5) * .9 - ${(1 - (o.moss ?? 0.6)).toFixed(3)} * .8);
        m *= step(.001, ${(o.moss ?? 0.6).toFixed(3)}); if (m > .01) { Surf M = surfTop(L_FOREST, vJadeW, tN, dist, 1.6); M.col *= vec3(.62, .84, .42); S = surfMix(S, M, m); }
        S.rough *= ${(1 - 0.5 * (o.wet ?? 0)).toFixed(3)}; S.col *= ${(1 - 0.35 * (o.wet ?? 0)).toFixed(3)};
        diffuseColor.rgb = S.col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = S.rough;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize((viewMatrix * vec4(S.n, 0.)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= S.ao; reflectedLight.directDiffuse *= mix(1., S.ao, .4);');
  }) as THREE.MeshStandardMaterial;
}
