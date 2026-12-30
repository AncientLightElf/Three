import * as THREE from 'three';
import type { Quality } from './quality';
import { G } from '../shaders/globals';

/** Objects on this layer are drawn after the opaque pass and may sample `copy` (rgb = scene, a = view depth). */
export const WATER_LAYER = 1;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export class Pipeline {
  readonly copy: THREE.WebGLRenderTarget;
  readonly resolution = new THREE.Vector2();
  private main: THREE.WebGLRenderTarget;
  private rays: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fs = new THREE.Scene();
  private mCopy: THREE.ShaderMaterial;
  private mPaint: THREE.ShaderMaterial;
  private mRays: THREE.ShaderMaterial;
  private mDown: THREE.ShaderMaterial;
  private mUp: THREE.ShaderMaterial;
  private mFinal: THREE.ShaderMaterial;
  exposure = 1;
  /** dynamic resolution, 0.55–1 */
  scale = 1;

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality) {
    renderer.autoClear = false;
    this.quad.frustumCulled = false;
    this.fs.add(this.quad);
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.main = rt({ depthBuffer: true, samples: q.msaa, depthTexture, storeMultisampledDepthBuffer: true } as THREE.RenderTargetOptions);
    this.copy = rt({ minFilter: THREE.LinearFilter });
    this.rays = rt();
    if (q.bloom) for (let i = 0; i < 5; i++) this.mips.push(rt());
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    const T = () => ({ value: null as THREE.Texture | null });
    this.mCopy = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform highp sampler2D tDepth; uniform vec2 uNF;
      void main(){ float d = texture2D(tDepth, vUv).x * 2. - 1.; float z = 2. * uNF.x * uNF.y / (uNF.y + uNF.x - d * (uNF.y - uNF.x));
        gl_FragColor = vec4(min(texture2D(tCol, vUv).rgb, 60.), z); }`,
      { tCol: { value: this.main.texture }, tDepth: { value: depthTexture }, uNF: { value: new THREE.Vector2() } });
    this.mPaint = mk('varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.); }', { t: { value: this.copy.texture } });
    this.mRays = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 uSunUv; uniform float uAmt, uAspect;
      // interleaved gradient noise minus its local mean: close to blue noise
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      float hash(vec2 p){ return fract(ign(p) + .25 * (ign(p + vec2(5.6, 3.1)) - ign(p.yx + 11.))); }
      void main(){ vec3 acc = vec3(0.); vec2 d = (uSunUv - vUv) / 26. * .92; vec2 u = vUv + d * hash(gl_FragCoord.xy); float w = 1.;
        for (int i = 0; i < 26; i++) { vec4 s = texture2D(t, clamp(u, .002, .998)); float sky = smoothstep(7400., 8600., s.a);
          acc += min(s.rgb, 5.) * sky * w; w *= .965; u += d; }
        vec2 q = (vUv - uSunUv) * vec2(uAspect, 1.);
        gl_FragColor = vec4(acc / 26. * uAmt * exp(-dot(q, q) * 1.5), texture2D(t, vUv).a); }`,
      { t: { value: this.copy.texture }, uSunUv: { value: new THREE.Vector2() }, uAmt: { value: 0 }, uAspect: { value: 1 } });
    this.mDown = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; if (first > .5) { c = min(c, 24.); float l = max(max(c.r, c.g), c.b); c *= smoothstep(.9, 2.6, l); c /= 1. + l * .12; } return c; }
      void main(){ gl_FragColor = vec4(s(vec2(0.)) * .25 + (s(vec2(1.)) + s(vec2(-1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .1875, 1.); }`,
      { t: T(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(t, vUv + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.);
        gl_FragColor = vec4(c / 16. * .82, 1.); }`,
      { t: T(), px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.mFinal = mk(/* glsl */ `varying vec2 vUv; uniform sampler2D t, tBloom, tRays, tCopy; uniform vec2 rpx; uniform float uRays;
      // edge-aware blur + upsample of the third-resolution shafts
      vec3 shafts(){ float z = texture2D(tCopy, vUv).a; vec3 a = vec3(0.); float w = 1e-4; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec4 s = texture2D(tRays, vUv + vec2(x, y) * rpx); float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) * exp(-abs(s.a - z) / (z * .12 + .5)); a += s.rgb * k; w += k; } return a / w; }
      uniform float uExp, uBloom, uTime, uNight, uWarm; uniform vec2 px;
      vec3 aces(vec3 v){ v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777) * v;
        v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * v, 0., 1.); }
      void main(){
        vec3 c = texture2D(t, vUv).rgb;
        vec3 b = (texture2D(t, vUv + vec2(px.x, 0.)).rgb + texture2D(t, vUv - vec2(px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., px.y)).rgb + texture2D(t, vUv - vec2(0., px.y)).rgb) * .25;
        c = max(c + clamp((c - b) * .22, -.04, .05), 0.);
        if (uRays > .5) c += shafts(); c += texture2D(tBloom, vUv).rgb * uBloom;
        c = aces(c * uExp * 1.32);
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(vec3(l), c, 1.10 - .22 * uNight);
        c = mix(c * vec3(.965, 1.0, 1.045), c * vec3(1.035, 1.005, .955), smoothstep(.08, .7, l));
        vec2 v = vUv - .5; c *= 1. - dot(v, v) * .42;
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
        gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.); }`,
      { t: { value: this.main.texture }, tBloom: { value: this.mips[0]?.texture ?? null }, tRays: { value: this.rays.texture }, tCopy: { value: this.copy.texture }, uRays: { value: q.godrays ? 1 : 0 }, rpx: { value: new THREE.Vector2() }, uExp: { value: 1 }, uBloom: { value: q.bloom ? 0.2 : 0 }, uTime: G.uTime, uNight: G.uNight, uWarm: { value: 0 }, px: { value: new THREE.Vector2() } });
  }

  setSize(w: number, h: number) {
    this.renderer.setPixelRatio(this.q.pixelRatio * this.scale);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(this.resolution);
    this.main.setSize(s.x, s.y);
    this.copy.setSize(s.x, s.y);
    this.rays.setSize(Math.ceil(s.x / 3), Math.ceil(s.y / 3));
    this.mips.forEach((m, i) => m.setSize(Math.max(2, s.x >> (i + 1)), Math.max(2, s.y >> (i + 1))));
    this.mFinal.uniforms.px.value.set(1 / s.x, 1 / s.y);
    this.mFinal.uniforms.rpx.value.set(3 / s.x, 3 / s.y);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.clear();
    camera.layers.set(0);
    r.render(scene, camera);

    this.mCopy.uniforms.uNF.value.set(camera.near, camera.far);
    this.pass(this.mCopy, this.copy);
    this.pass(this.mPaint, this.main); // multisampled colour was resolved away; restore it before the second pass
    camera.layers.set(WATER_LAYER);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.render(scene, camera);
    r.shadowMap.autoUpdate = auto;
    camera.layers.set(0);

    if (this.q.godrays) {
      const s = _v.copy(G.uSun.value).multiplyScalar(5000).add(camera.position).project(camera);
      const facing = G.uSun.value.dot(camera.getWorldDirection(_d));
      this.mRays.uniforms.uSunUv.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
      this.mRays.uniforms.uAspect.value = camera.aspect;
      this.mRays.uniforms.uAmt.value = THREE.MathUtils.smoothstep(facing, 0.05, 0.5) * 0.24 * G.uSunVisible.value;
      this.pass(this.mRays, this.rays);
    }
    let src: THREE.WebGLRenderTarget = this.main;
    this.mips.forEach((m, i) => {
      this.mDown.uniforms.t.value = src.texture;
      this.mDown.uniforms.px.value.set(1 / src.width, 1 / src.height);
      this.mDown.uniforms.first.value = i === 0 ? 1 : 0;
      this.pass(this.mDown, m);
      src = m;
    });
    for (let i = this.mips.length - 1; i > 0; i--) {
      this.mUp.uniforms.t.value = this.mips[i].texture;
      this.mUp.uniforms.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.pass(this.mUp, this.mips[i - 1]);
    }
    this.mFinal.uniforms.uExp.value = this.exposure;
    this.pass(this.mFinal, null);
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fs, this.cam);
  }
}
const _v = new THREE.Vector3(), _d = new THREE.Vector3();
