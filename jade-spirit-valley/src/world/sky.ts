import * as THREE from 'three';
import type { Layout } from './heightfield';
import { G, NOISE_GLSL } from '../shaders/globals';

interface Key { e: number; sun: string; power: number; zenith: string; horizon: string; cool: string; warm: string; warmth: number; env: number; exposure: number }
/** keyed on sine of sun elevation */
const KEYS: Key[] = [
  { e: -0.32, sun: '#8fa9d8', power: 0.0, zenith: '#0a1226', horizon: '#1d3050', cool: '#182a42', warm: '#24395a', warmth: 0.8, env: 2.1, exposure: 2.45 },
  { e: -0.12, sun: '#ff9a62', power: 0.0, zenith: '#1a2850', horizon: '#6a566e', cool: '#3a4462', warm: '#b45a3c', warmth: 0.8, env: 1.35, exposure: 1.75 },
  { e: 0.0, sun: '#ff7434', power: 0.9, zenith: '#26365f', horizon: '#d98a62', cool: '#5c5c78', warm: '#ff8a44', warmth: 1.5, env: 0.8, exposure: 1.18 },
  { e: 0.16, sun: '#ffb06a', power: 3.6, zenith: '#3a5f94', horizon: '#ddb48e', cool: '#7e92a6', warm: '#ffbe7c', warmth: 1.35, env: 0.88, exposure: 1.04 },
  { e: 0.42, sun: '#ffdcae', power: 4.9, zenith: '#3f78b4', horizon: '#b9cbd2', cool: '#86a7ba', warm: '#ffe3b4', warmth: 1.1, env: 0.95, exposure: 0.98 },
  { e: 1.0, sun: '#fff1d8', power: 5.4, zenith: '#3673b8', horizon: '#b4cedd', cool: '#8db2c8', warm: '#fff0d2', warmth: 1.0, env: 1.0, exposure: 0.94 },
];
const LIN = KEYS.map((k) => ({ ...k, c: [k.sun, k.zenith, k.horizon, k.cool, k.warm].map((h) => new THREE.Color(h)) }));

const FRAG = /* glsl */ `
varying vec3 vDir; uniform vec3 uSunDir, uMoonDir, uSunCol, uZenith, uHorizon, uFogCool, uFogWarm, uSun; uniform float uTime, uNight, uDisc;
${NOISE_GLSL}
vec3 clouds(vec3 d, vec3 sky){
  if (d.y < .015) return sky;
  vec2 p = d.xz / (d.y + .13);
  float w = jFbm(p * .55 + uTime * .0035), n = jFbm(p * 1.05 + w * 1.4 + uTime * .006), hi = jFbm(vec2(p.x * .5, p.y * 2.4) * 1.1 + 40. - uTime * .004);
  float c = smoothstep(.50, .80, n + (w - .5) * .55), ci = smoothstep(.52, .85, hi) * .42;
  float lit = smoothstep(.85, .45, jFbm(p * 1.05 + w * 1.4 + uTime * .006 + uSunDir.xz * .16));
  float s = max(dot(d, uSunDir), 0.);
  vec3 warm = uSunCol * (.20 + .34 * lit + .9 * pow(s, 10.)), shade = mix(uHorizon, uZenith, .35) * .75;
  float fade = smoothstep(.015, .22, d.y);
  sky = mix(sky, shade * .7 + warm * .8 + uHorizon * .22, ci * fade);
  return mix(sky, mix(shade, warm + uHorizon * .35, .35 + .65 * lit), c * fade * .9);
}
void main(){
  vec3 d = normalize(vDir); float y = max(d.y, 0.), s = max(dot(d, uSunDir), 0.), m = max(dot(d, uMoonDir), 0.);
  vec3 c = mix(uHorizon, uZenith, 1. - exp(-y * 3.4));
  c += uSunCol * (.028 * pow(s, 5.) + .10 * pow(s, 60.)) * smoothstep(-.18, .05, uSunDir.y);
  c = mix(c, c * vec3(1.25, .82, .66) + uSunCol * .03, pow(s, 2.) * exp(-y * 5.) * smoothstep(.35, 0., abs(uSunDir.y)));
  if (uNight > .01) {
    vec2 g = d.xz / (1. + abs(d.y)) * 210.; vec2 id = floor(g); float h = jHash(id);
    vec2 o = vec2(jHash(id + 7.), jHash(id + 13.)) * .7 + .15;
    float star = step(.965, h) * smoothstep(.13, .0, length(fract(g) - o)) * (.45 + .55 * sin(uTime * (1. + h * 3.) + h * 90.));
    float band = jFbm(d.xz * 3. + d.y * 2.) * smoothstep(.55, .0, abs(dot(d, normalize(vec3(.6, .35, -.7)))));
    c += uNight * uNight * (star * vec3(.9, .95, 1.1) * 1.3 + band * vec3(.018, .022, .038)) * smoothstep(0., .25, d.y);
    c += uNight * vec3(.62, .72, .95) * (.05 * pow(m, 90.) + .010 * pow(m, 8.));
    if (uDisc > .5) { float md = smoothstep(.99955, .99966, m); c += md * uNight * vec3(1.6, 1.7, 1.9) * (.62 + .38 * jFbm((d - uMoonDir).xy * 190. + 9.)); }
  }
  c = clouds(d, c);
  c += uDisc * uSunCol * 26. * smoothstep(.99965, .99985, dot(d, uSunDir)) * smoothstep(-.03, .01, d.y);
  vec3 fd = normalize(vec3(d.x, max(d.y, .02), d.z)); float fs = max(dot(fd, uSun), 0.);
  vec3 fogc = mix(uFogCool, uFogWarm, pow(fs, 5.) * .85 + pow(fs, 1.6) * .22);
  c = mix(c, fogc, exp(-max(d.y, 0.) * 13.) * .92);
  gl_FragColor = vec4(c, 1.);
}`;

/** Sun, moon, sky dome, environment light. `hours` runs 0–24 and wraps. */
export class DayCycle {
  hours = 7.4;
  /** real seconds for one full day */
  dayLength = 960;
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly sunDir = new THREE.Vector3();
  exposure = 1;
  private moonDir = new THREE.Vector3();
  private set: THREE.Vector3;
  private top: THREE.Vector3;
  private u: Record<string, THREE.IUniform>;
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private env?: THREE.WebGLRenderTarget;
  private envHour = NaN;

  constructor(renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private layout: Layout, private shadowRadius: number, shadowSize: number) {
    this.set = new THREE.Vector3(...layout.sunSet);
    this.top = new THREE.Vector3(...layout.sunTop);
    this.u = {
      uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir }, uSunCol: { value: new THREE.Color() }, uDisc: { value: 1 },
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uFogCool: G.uFogCool, uFogWarm: G.uFogWarm, uSun: G.uSun, uTime: G.uTime, uNight: G.uNight,
    };
    const make = (extra: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
      uniforms: { ...this.u, ...extra }, side: THREE.BackSide, depthWrite: false, fog: false, fragmentShader: FRAG,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), make({}));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1000; // after opaque geometry: early-z rejects hidden sky
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), make({ uDisc: { value: 0 } })));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const l = this.light, c = l.shadow.camera;
    l.castShadow = true;
    l.shadow.mapSize.setScalar(shadowSize);
    l.shadow.bias = -0.00025; l.shadow.normalBias = 0.05; l.shadow.radius = 2.2;
    c.left = c.bottom = -shadowRadius; c.right = c.top = shadowRadius; c.near = 1; c.far = 520;
    scene.add(this.dome, l, l.target);
  }

  get label() {
    const m = Math.floor(this.hours * 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  update(dt: number, focus: THREE.Vector3, rate = 1) {
    this.hours = (this.hours + (dt * rate * 24) / this.dayLength + 24) % 24;
    const a = ((this.hours - 6) / 12) * Math.PI;
    this.sunDir.copy(this.set).multiplyScalar(-Math.cos(a)).addScaledVector(this.top, Math.sin(a)).normalize();
    this.moonDir.copy(this.set).multiplyScalar(Math.cos(a)).addScaledVector(this.top, -Math.sin(a)).normalize();
    const e = this.sunDir.y;
    let i = 0;
    while (i < LIN.length - 2 && e > LIN[i + 1].e) i++;
    const A = LIN[i], B = LIN[i + 1], t = THREE.MathUtils.clamp((e - A.e) / (B.e - A.e), 0, 1);
    const num = (k: 'power' | 'warmth' | 'env' | 'exposure') => A[k] + (B[k] - A[k]) * t;
    const col = (out: THREE.Color, k: number, s = 1) => out.copy(A.c[k]).lerp(B.c[k], t).multiplyScalar(s);
    const night = THREE.MathUtils.smoothstep(-e, 0.02, 0.26), moonUp = e < -0.03;
    G.uNight.value = night;
    col(this.u.uSunCol.value, 0, Math.max(0.55 * (1 - night), num('power') * 0.62));
    col(this.u.uZenith.value, 1); col(this.u.uHorizon.value, 2);
    col(G.uFogCool.value, 3); col(G.uFogWarm.value, 4, num('warmth'));
    this.exposure = num('exposure');

    const dir = moonUp ? this.moonDir : this.sunDir;
    const power = moonUp ? 1.15 * THREE.MathUtils.smoothstep(-e, 0.03, 0.2) : num('power') * THREE.MathUtils.smoothstep(e, -0.03, 0.06);
    if (moonUp) this.light.color.set('#9db8ea'); else col(this.light.color, 0);
    this.light.intensity = power;
    G.uSun.value.copy(dir);
    G.uSunColor.value.copy(this.light.color).multiplyScalar(power);
    G.uSunVisible.value = moonUp ? 0 : 1;
    const deg = THREE.MathUtils.radToDeg(((moonUp ? a - Math.PI : a) + Math.PI * 2) % (Math.PI * 2)), arc = this.layout.arc;
    G.uSunSlice.value = THREE.MathUtils.clamp(((deg - arc[0]) / (arc[arc.length - 1] - arc[0])) * (arc.length - 1), 0, arc.length - 1.001);

    // texel-snapped shadow frustum around the focus
    const l = this.light, texel = (2 * this.shadowRadius) / l.shadow.mapSize.x;
    const low = Math.max(dir.y, 0.1);
    const d = _v.copy(dir).setY(low).normalize();
    _q.setFromUnitVectors(_z, d); _i.copy(_q).invert();
    _p.copy(focus).applyQuaternion(_i); _p.x = Math.round(_p.x / texel) * texel; _p.y = Math.round(_p.y / texel) * texel; _p.applyQuaternion(_q);
    l.target.position.copy(_p); l.position.copy(_p).addScaledVector(d, 260);

    const dh = Math.abs(this.hours - this.envHour);
    if (!(Math.min(dh, 24 - dh) <= 0.12)) {
      this.envHour = this.hours;
      const old = this.env;
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 10, { size: 128 });
      this.scene.environment = this.env.texture;
      old?.dispose();
    }
    this.scene.environmentIntensity = num('env');
  }
}
const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _i = new THREE.Quaternion();
