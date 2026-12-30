import * as THREE from 'three';
import type { Heightfield } from '../world/heightfield';

/** Uniforms injected into every material that has fog enabled. */
export const G = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
  uFogCool: { value: new THREE.Color(0.40, 0.55, 0.66) },
  uFogWarm: { value: new THREE.Color(1.25, 0.98, 0.68) },
  /** density at base, 1/scale height, base y, max */
  uFog: { value: new THREE.Vector4(0.00092, 1 / 115, 0, 0.96) },
  uWind: { value: new THREE.Vector3(0.86, 0.5, 1) },
  uMapHalf: { value: 1024 },
  uMapCell: { value: 2 },
  uHeightTex: { value: null as THREE.Texture | null },
  uShadowTex: { value: null as THREE.Texture | null },
  /** fractional layer of uShadowTex for the current sun/moon position */
  uSunSlice: { value: 0 },
  uSunVisible: { value: 1 },
  uNight: { value: 0 },
  uMaskTex: { value: null as THREE.Texture | null },
  /** cave interior: centre xyz + radius; daylight fades out inside */
  uCave: { value: new THREE.Vector4(0, -999, 0, 1) },
  /** distance where tree meshes hand over to impostors */
  uTreeFar: { value: 1e6 },
  uPlayer: { value: new THREE.Vector3() },
};

export const NOISE_GLSL = /* glsl */ `
float jHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float jNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(jHash(i), jHash(i+vec2(1,0)), f.x), mix(jHash(i+vec2(0,1)), jHash(i+vec2(1,1)), f.x), f.y); }
float jFbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*jNoise(p); p=p*2.03+17.1; a*=.5; } return s; }`;

/** Analytic exponential height fog, warm towards the sun. */
export const FOG_GLSL = /* glsl */ `
uniform vec3 uSun, uFogCool, uFogWarm; uniform vec4 uFog;
vec3 jadeFogColor(vec3 dir){
  float s = max(dot(dir, uSun), 0.);
  vec3 c = mix(uFogCool, uFogWarm, pow(s, 5.) * .85 + pow(s, 1.6) * .22);
  return c * mix(.82, 1.06, smoothstep(-.1, .35, dir.y));
}
float jadeFogAmount(vec3 cam, vec3 p){
  vec3 d = p - cam; float L = length(d); float k = uFog.y;
  float a = exp(-max(cam.y - uFog.z, -40.) * k), t = d.y * k;
  float integ = abs(t) > 1e-3 ? (1. - exp(-t)) / t : 1.;
  return min(1. - exp(-uFog.x * L * a * integ - L * .00034), uFog.w); // valley haze + clear-air scattering that also reaches the summits
}
vec3 jadeFog(vec3 col, vec3 cam, vec3 p){
  float f = jadeFogAmount(cam, p), L = length(p - cam), far = 1. - exp(-L * .00085); vec3 dir = (p - cam) / max(L, 1e-3), air = jadeFogColor(dir);
  // nearby haze is neutral; with distance colour drains first, then ranges turn blue, then pale
  float glow = pow(max(dot(dir, uSun), 0.), 3.); air *= mix(vec3(1.04, 1., .94), mix(vec3(.78, .95, 1.17), vec3(.98, 1.04, 1.12), far * far), far) * (1. - glow) + glow;
  col = mix(col, vec3(dot(col, vec3(.25, .6, .15))) * vec3(.92, 1., 1.10), far * .6);
  return mix(col, air, f);
}`;

export const TERRAIN_LIGHT_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uShadowTex; uniform sampler2D uMaskTex; uniform float uSunSlice; uniform float uMapHalf, uMapCell; uniform vec4 uCave;
vec2 jadeMapUv(vec2 xz){ return (xz + uMapHalf + .5 * uMapCell) / (2. * uMapHalf); }
float jadeCave(vec3 p){ return 1. - smoothstep(uCave.w * .55, uCave.w, length((p - uCave.xyz) * vec3(1., 1.4, 1.))); }
float jadeSun(vec3 p){
  vec2 u = jadeMapUv(p.xz); float s = floor(uSunSlice);
  float h = mix(texture(uShadowTex, vec3(u, s)).r, texture(uShadowTex, vec3(u, s + 1.)).r, uSunSlice - s);
  if (max(abs(u.x - .5), abs(u.y - .5)) > .497) h = -99.;
  return smoothstep(-2.2, 2.2, p.y - h) * (1. - jadeCave(p));
}
float jadeSky(vec3 p){ float a = texture2D(uMaskTex, jadeMapUv(p.xz)).a; return mix(.42, 1.06, a) * mix(1., .13, jadeCave(p)); }`;

const C = THREE.ShaderChunk as Record<string, string>;

/** Replace three's fog with the valley atmosphere and feed baked terrain light into every lit material. */
export function installGlobals(hf: Heightfield) {
  G.uHeightTex.value = hf.heightTex;
  G.uShadowTex.value = hf.shadowTex;
  G.uMaskTex.value = hf.maskTex;
  G.uMapHalf.value = hf.half;
  G.uMapCell.value = hf.cell;

  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vJadeW;\n#endif';
  C.fog_vertex = /* glsl */ `#ifdef USE_FOG
    vec4 jw = vec4(transformed, 1.);
    #ifdef USE_BATCHING
      jw = batchingMatrix * jw;
    #endif
    #ifdef USE_INSTANCING
      jw = instanceMatrix * jw;
    #endif
    vJadeW = (modelMatrix * jw).xyz;
  #endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vJadeW;\n uniform float uTime, uNight;\n${FOG_GLSL}\n${TERRAIN_LIGHT_GLSL}\n#endif`;
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = jadeFog(gl_FragColor.rgb, cameraPosition, vJadeW);\n#endif';
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
     #ifdef USE_FOG
       directLight.color *= jadeSun(vJadeW);
     #endif`,
  );
  C.aomap_fragment += `
  #if defined(USE_FOG) && defined(STANDARD)
    float jSky = jadeSky(vJadeW);
    reflectedLight.indirectDiffuse *= jSky;
    reflectedLight.indirectSpecular *= jSky * jSky;
  #endif`;

  THREE.Material.prototype.onBeforeCompile = function (shader) { Object.assign(shader.uniforms, G); };
}

/** Compose shader edits on top of the global hook. */
export function patch(mat: THREE.Material, key: string, edit: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, G); edit(s); };
  mat.customProgramCacheKey = () => key;
  return mat;
}
