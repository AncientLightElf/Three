import * as THREE from 'three';
import type { Heightfield } from './heightfield';
import { WATER_LAYER, type Pipeline } from '../core/pipeline';
import { FOG_GLSL, G, NOISE_GLSL, TERRAIN_LIGHT_GLSL } from '../shaders/globals';

const VERT = /* glsl */ `
varying vec3 vP; varying float vView; varying float vSlope; attribute float aSlope;
#ifdef POOL
attribute float aGround; varying float vGround;
#endif
uniform float uTime, uSeaMode; uniform sampler2D uHeightTex; uniform float uMapHalf, uMapCell;
void main(){
  vec3 p = (modelMatrix * vec4(position, 1.)).xyz; vSlope = aSlope;
  if (uSeaMode > .5) {
    vec2 u = clamp((p.xz + uMapHalf + .5 * uMapCell) / (2. * uMapHalf), 0., 1.);
    float deep = smoothstep(-1., -9., texture2D(uHeightTex, u).r); float d = length(p.xz - cameraPosition.xz);
    float k = mix(.32, 1., deep) * (1. - smoothstep(300., 1400., d));
    p.y += k * (.26 * sin(p.x * .055 + p.z * .11 - uTime * 1.05) + .17 * sin(p.x * -.12 + p.z * .16 - uTime * 1.5 + 1.) + .09 * sin(p.x * .31 + p.z * .22 - uTime * 2.1));
  }
  #ifdef POOL
  vGround = aGround;
#endif
  vP = p; vec4 v = viewMatrix * vec4(p, 1.); vView = -v.z; gl_Position = projectionMatrix * v;
}`;

const FRAG = /* glsl */ `
precision highp float;
#ifdef POOL
varying float vGround;
#endif
varying vec3 vP; varying float vView; varying float vSlope;
uniform sampler2D tScene, uHeightTex, uFlowTex; uniform samplerCube tEnv; uniform vec2 uRes; uniform float uTime, uSeaMode, uEnvI, uNight; uniform vec3 uSunColor; uniform mat4 uProj, uView;
${NOISE_GLSL}\n${FOG_GLSL}\n${TERRAIN_LIGHT_GLSL}
float hgt(vec2 p){ return jNoise(p) * .6 + jNoise(p * 2.13 + 7.7) * .3 + jNoise(p * 4.7 + 3.1) * .12; }
vec2 grad(vec2 p){ const float e = .09; float h = hgt(p); return vec2(hgt(p + vec2(e, 0.)) - h, hgt(p + vec2(0., e)) - h) / e; }
void main(){
  vec2 suv = gl_FragCoord.xy / uRes; float dist = length(vP - cameraPosition); vec3 V = normalize(cameraPosition - vP);
  vec2 muv = jadeMapUv(vP.xz); bool inMap = max(abs(muv.x - .5), abs(muv.y - .5)) < .498;
  float ground = inMap ? texture2D(uHeightTex, muv).r : -40.;
#ifdef POOL
  ground = vGround;
#endif
  float depth = max(vP.y - ground, 0.);
  vec2 flow = uSeaMode > .5 ? vec2(0.) : texture2D(uFlowTex, muv).rg * 2. - 1.; float fs = length(flow);
#ifdef POOL
  flow = vec2(.03, .06); fs = 0.;
#endif
 
  float rapid = clamp(vSlope * 1.6, 0., 1.);
  // two-phase flow mapping
  float speed = mix(1.1, 4.2, rapid), T = uTime * .45, p0 = fract(T), p1 = fract(T + .5);
  vec2 g;
  if (uSeaMode > .5) g = grad(vP.xz * .22 + uTime * vec2(.11, -.22)) * .55 + grad(vP.xz * .9 - uTime * vec2(.35, .28)) * .42 + grad(vP.zx * .045 + uTime * .05) * .5;
  else {
    vec2 f = flow * speed * 2.2; vec2 q = vP.xz * vec2(.62);
    g = mix(grad(q - f * p0 * .62) , grad(q - f * p1 * .62 + 13.7), abs(1. - 2. * p0));
    g = g * mix(.34, 1.1, clamp(fs * .75 + rapid, 0., 1.)) + grad(vP.xz * 1.9 + uTime * vec2(.21, -.17)) * .13;
  }
  float far = 1. / (1. + dist * .012);
#ifdef POOL
  g *= .42;
#endif
  vec3 N = normalize(vec3(-g.x * .32 * mix(.35, 1., far), 1., -g.y * .32 * mix(.35, 1., far)));

  // refraction with depth rejection
  vec4 s0 = texture2D(tScene, suv); vec2 off = N.xz * .055 * clamp(depth, 0., 1.6) / (1. + dist * .05);
  vec4 s1 = texture2D(tScene, clamp(suv + off, .001, .999)); vec4 sc = s1.a > vView ? s1 : s0;
  float path = max(sc.a - vView, 0.) * dist / max(vView, .01); path = min(path, depth * 6. + 1.);
  float sun = jadeSun(vP); float sky = jadeSky(vP);
  vec3 absorb = uSeaMode > .5 ? vec3(.36, .085, .062) : vec3(.40, .105, .115);
  vec3 body = (uSeaMode > .5 ? vec3(.010, .078, .094) : vec3(.014, .080, .064));
#ifdef POOL
  absorb = vec3(.62, .13, .15); body = vec3(.014, .175, .165);
#endif
  vec3 lightIn = uSunColor * .22 * mix(.35, 1., smoothstep(.05, .4, uSun.y)) * (.25 + .75 * sun) * max(uSun.y, .06) + uFogCool * .55 * sky;
  vec3 trans = exp(-absorb * path * 1.35); vec3 col = sc.rgb * trans + body * lightIn * (1. - trans) * 2.3;
  float low0 = 1. - smoothstep(.03, .3, uSun.y); float caust = pow(1. - abs(jNoise(vP.xz * 1.5 + g * .9 + uTime * .3) - .5) * 2., 6.); col += sc.rgb * caust * sun * trans * .34 * (1. - low0) * smoothstep(2.6, .2, depth) * smoothstep(.02, .3, depth);

  // reflection: screen-space march, sky as fallback
  vec3 R = reflect(-V, N); R.y = abs(R.y) + .002; vec3 refl = textureLod(tEnv, vec3(-R.x, R.yz) * vec3(ENV_FLIP, 1., 1.), 1.).rgb * uEnvI; float ssr = 0.; vec3 ssc = vec3(0.);
#ifdef SSR
  { vec3 vp = (uView * vec4(vP, 1.)).xyz, vd = normalize((uView * vec4(R, 0.)).xyz); float st = .35 + dist * .018, t = st * (1. + jHash(gl_FragCoord.xy) * .8); float hit = 0.; vec2 hu = vec2(0.);
    for (int i = 0; i < 26; i++) { vec3 q = vp + vd * t; if (q.z > -.1) break; vec4 c = uProj * vec4(q, 1.); vec2 u = c.xy / c.w * .5 + .5; if (max(abs(u.x - .5), abs(u.y - .5)) > .499) break;
      float z = texture2D(tScene, u).a, dz = -q.z - z; if (dz > 0. && dz < st * 3.5 + 2. && z > vView * .6) { float a = t - st, b = t; for (int k = 0; k < 4; k++) { float m = (a + b) * .5; vec3 w = vp + vd * m; vec4 e = uProj * vec4(w, 1.); vec2 y = e.xy / e.w * .5 + .5; if (-w.z > texture2D(tScene, y).a) b = m; else a = m; u = y; } hu = u; hit = 1.; break; }
      st *= 1.16; t += st; }
    vec2 ed = smoothstep(vec2(.5), vec2(.40), abs(hu - .5)); ssr = hit * ed.x * ed.y; ssc = min(texture2D(tScene, hu).rgb, 6.); }
#endif
  if (inMap && ssr < .99) {
    float t = 5. + dist * .04, lit = 0.; vec3 q = vP;
    for (int i = 0; i < 9; i++) { q = vP + R * t; vec2 u = jadeMapUv(q.xz); if (max(abs(u.x - .5), abs(u.y - .5)) > .497) break; float over = texture2D(uHeightTex, u).r - q.y; if (over > 0.) { lit = smoothstep(0., 1. + t * .10, over); break; } t *= 1.62; }
    vec3 land = vec3(.105, .115, .078) * (uSunColor * .30 * jadeSun(q) * max(uSun.y, .1) + uFogCool * .75);
    refl = mix(refl, jadeFog(land, vP, q), lit);
  }
  refl = mix(refl, ssc, ssr);
  float F = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.); F = mix(F, F * .55, rapid);
  col = mix(col, refl, F);
  vec3 H = normalize(uSun + V); float nh = max(dot(N, H), 0.), glit = pow(nh, mix(900., 260., smoothstep(30., 600., dist)));
  float low = 1. - smoothstep(.03, .3, uSun.y); col += uSunColor * sun * glit * mix(1., .45, low) * (uSeaMode > .5 ? 7. : 4.5) * (.02 + F);

  // foam: shorelines, rapids and falls
  float n1 = jFbm(vP.xz * 1.35 - flow * speed * p0 * 1.2 + 3.), n2 = jFbm(vP.xz * 1.35 - flow * speed * p1 * 1.2 + 31.); float fn = mix(n1, n2, abs(1. - 2. * p0));
  float foam;
  if (uSeaMode > .5) { float w = depth + (jFbm(vP.xz * .16) - .5) * .8; float band = sin(w * 3.4 + uTime * 1.05 + jNoise(vP.xz * .06) * 5.); foam = smoothstep(.45, 1., band) * smoothstep(1.9, .15, depth) * smoothstep(.34, .62, fn); foam = max(foam, smoothstep(.30, .02, depth) * smoothstep(.30, .55, fn)); foam = max(foam, smoothstep(.62, .8, jFbm(vP.xz * .11 + uTime * .06)) * smoothstep(.55, .7, fn) * .22); }
  else { foam = smoothstep(.16, .0, depth) * smoothstep(.35, .6, fn) * .55 * smoothstep(0., .3, fs + .12) + rapid * smoothstep(.30, .56, fn + rapid * .22) + smoothstep(.62, .72, fn) * fs * .20; }
  foam = clamp(foam, 0., 1.);
  vec3 fcol = vec3(.80, .86, .88) * (uSunColor * .20 * sun * max(uSun.y + .25, .2) + uFogCool * .85 * sky + .01);
  col = mix(col, fcol, foam * .88);
  float edge = smoothstep(0., .07, depth); col = mix(s0.rgb, col, edge);
  gl_FragColor = vec4(jadeFog(col, cameraPosition, vP), 1.);
}`;

export class Water {
  private uniforms: Record<string, THREE.IUniform>;

  constructor(scene: THREE.Scene, hf: Heightfield, pipe: Pipeline, ssr: boolean) {
    // filtered half-float copy: precise enough for depth tinting
    const src = hf.h, half = new Uint16Array(src.length);
    for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i]);
    const ht = new THREE.DataTexture(half, hf.n, hf.n, THREE.RedFormat, THREE.HalfFloatType);
    ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true;
    this.uniforms = {
      ...G, uHeightTex: { value: ht }, uFlowTex: { value: hf.flowTex }, tScene: { value: pipe.copy.texture }, tEnv: { value: null },
      uRes: { value: pipe.resolution }, uProj: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uEnvI: { value: 1 },
    };
    this.mat = (sea, pool = false) => new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uSeaMode: { value: sea ? 1 : 0 } }, vertexShader: VERT, fragmentShader: FRAG,
      defines: { ...(ssr ? { SSR: 1 } : {}), ...(pool ? { POOL: 1 } : {}), ENV_FLIP: '-1.' }, side: THREE.DoubleSide,
    });
    const add = (g: THREE.BufferGeometry, sea: boolean) => {
      const m = new THREE.Mesh(g, this.mat(sea)); m.layers.set(WATER_LAYER); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m;
    };
    add(this.riverSheet(hf), false);
    this.sea = add(this.seaGrid(), true);
    this.sea.position.y = hf.layout.sea;
  }
  private sea: THREE.Mesh;
  private mat: (sea: boolean, pool?: boolean) => THREE.ShaderMaterial;

  /** Still water away from the heightfield; `aGround` holds the bed height below each vertex. */
  pool(g: THREE.BufferGeometry) {
    g.setAttribute('aSlope', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
    const m = new THREE.Mesh(g, this.mat(false, true)); m.layers.set(WATER_LAYER); m.renderOrder = 1; return m;
  }

  update(camera: THREE.PerspectiveCamera, env: THREE.Texture | null, envI: number) {
    this.uniforms.uProj.value.copy(camera.projectionMatrix);
    this.uniforms.uView.value.copy(camera.matrixWorldInverse);
    this.uniforms.tEnv.value = env; this.uniforms.uEnvI.value = envI;
    this.sea.position.x = Math.round(camera.position.x / 8) * 8; this.sea.position.z = Math.round(camera.position.z / 8) * 8;
  }

  /** One sheet y = level(z), trimmed to cells that touch a channel or a lake. */
  private riverSheet(hf: Heightfield) {
    const { levelZ0, fallsZ } = hf.layout, zs: number[] = [];
    for (let z = levelZ0; z < 880; z += fallsZ.some((f) => Math.abs(z - f) < 6) ? 0.5 : 2) zs.push(z);
    const X0 = -720, dx = 4, nx = 315, pos: number[] = [], slope: number[] = [], idx: number[] = [], ids = new Map<number, number>();
    const wet = zs.map((z) => Array.from({ length: nx + 1 }, (_, i) => hf.maskAt(X0 + i * dx, z, 1) > 0.04 && hf.height(X0 + i * dx, z) < hf.level(z) + 3));
    const vert = (i: number, j: number) => {
      const k = j * (nx + 1) + i, known = ids.get(k);
      if (known !== undefined) return known;
      const z = zs[j];
      pos.push(X0 + i * dx, hf.level(z), z);
      slope.push(Math.max(0, hf.level(z - 0.6) - hf.level(z + 0.6)) / 1.2);
      ids.set(k, slope.length - 1);
      return slope.length - 1;
    };
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < nx; i++) {
        if (!(wet[j][i] || wet[j][i + 1] || wet[j + 1][i] || wet[j + 1][i + 1])) continue;
        const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j), d = vert(i + 1, j + 1);
        idx.push(a, b, c, c, b, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 1));
    g.setIndex(idx);
    return g;
  }

  /** Camera-centred grid, dense near the viewer, stretched to the horizon. */
  private seaGrid() {
    const n = 120, pos: number[] = [], idx: number[] = [];
    const f = (i: number) => { const t = (i / n) * 2 - 1; return Math.sign(t) * (Math.abs(t) * 170 + Math.abs(t) ** 5 * 7000); };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(f(i), 0, f(j));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSlope', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx);
    return g;
  }
}
