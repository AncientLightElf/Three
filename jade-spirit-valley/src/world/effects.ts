import * as THREE from 'three';
import { WATER_LAYER, type Pipeline } from '../core/pipeline';
import { FOG_GLSL, G, NOISE_GLSL, TERRAIN_LIGHT_GLSL } from '../shaders/globals';
import type { Heightfield } from './heightfield';
import type { Landmarks } from './landmarks';

const LIT = 'uniform vec3 uSunColor; uniform float uTime, uNight;';

/** Falling water; positions are world space, uv = metres across and metres fallen */
export const fallMaterial = () => {
  return new THREE.ShaderMaterial({
    uniforms: { ...G }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; varying vec2 vU; ${LIT}\n${NOISE_GLSL}\n${FOG_GLSL}\n${TERRAIN_LIGHT_GLSL}
      void main(){ float fall = sqrt(vU.y + 1.) * 3.1 - uTime * 2.6; float a = jNoise(vec2(vU.x * 2.6, fall * .55)), b = jNoise(vec2(vU.x * 7.5 + 9., fall * 1.3)), c = jFbm(vec2(vU.x * .8 + 4., fall * .32));
        float d = a * .42 + b * .30 + c * .5; float al = smoothstep(.34, .78, d + .10 * smoothstep(0., 9., vU.y)); float edge = jNoise(vec2(vU.y * .35, 3.)) * .4;
        vec3 light = uSunColor * .24 * jadeSun(vP) * (.35 + .65 * d) + uFogCool * .85 * jadeSky(vP) + .012; vec3 col = mix(vec3(.42, .60, .62), vec3(.93, .97, 1.), smoothstep(.45, .85, d)) * light;
        gl_FragColor = vec4(jadeFog(col, cameraPosition, vP), al * .92); }`,
  });
};

/** Waterfalls, spray, lake mist, chimney and volcano smoke, lava, portal surfaces, floating crystal. */
export class Effects {
  private spin: THREE.Object3D[] = [];

  constructor(private scene: THREE.Scene, private hf: Heightfield, private pipe: Pipeline, marks: Landmarks, rich: boolean) {
    this.falls(rich);
    this.billows(marks, rich);
    this.lava();
    this.portals();
    this.crystal(marks.towerTop);
  }

  private add(o: THREE.Mesh, order: number) { o.layers.set(WATER_LAYER); o.renderOrder = order; this.scene.add(o); return o; }

  private falls(rich: boolean) {
    const { hf } = this, { channels, fallsZ } = hf.layout, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const f of fallsZ)
      for (const c of channels) {
        const at = (z: number) => { let i = 0; while (i < c.z.length - 2 && c.z[i + 1] < z) i++; const t = (z - c.z[i]) / (c.z[i + 1] - c.z[i]); return { x: c.x[i] + (c.x[i + 1] - c.x[i]) * t, w: c.w[i] }; };
        if (c.z[0] > f - 4 || c.z[c.z.length - 1] < f + 4) continue;
        const z0 = f - 2.4, top = hf.level(z0), a = at(z0), b = at(f + 3), drop = top - hf.level(f + 3), dx = b.x - a.x, dz = 5.4, dl = Math.hypot(dx, dz), sx = -dz / dl, sz = dx / dl;
        for (let layer = 0; layer < 2; layer++) {
          const base = pos.length / 3, nx = 18, ny = 26, reach = 3.2 + drop * 0.055 + layer * 0.8;
          for (let j = 0; j <= ny; j++)
            for (let i = 0; i <= nx; i++) {
              const v = j / ny, u = i / nx - 0.5, out = reach * Math.sqrt(v) + 0.3 * Math.sin(i * 1.9 + layer * 2), w = (a.w * 1.75 - layer * 1.1) * (1 + 0.16 * v);
              pos.push(a.x + (dx / dl) * out + sx * u * w, top + 0.08 - (drop + 0.7) * v ** 1.02, z0 + (dz / dl) * out + sz * u * w); uv.push(u * w, v * drop);
            }
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = base + j * (nx + 1) + i; idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); }
        }
      }
    // brooks stepping down from terrace to terrace
    for (const c of hf.layout.cascades) {
      let run = 0; const base = pos.length / 3, nx = rich ? 8 : 4, n = c.x.length;
      for (let i = 0; i < n; i++) {
        const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), dx = c.x[q] - c.x[p], dz = c.z[q] - c.z[p], l = Math.hypot(dx, dz) || 1, w = c.w * (0.8 + 0.25 * Math.sin(i * 0.7));
        if (i) run += Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1], c.y[i] - c.y[i - 1]);
        for (let k = 0; k <= nx; k++) { const u = k / nx - 0.5; pos.push(c.x[i] - (dz / l) * u * w * 2.2, c.y[i] + 0.12 - 0.5 * u * u, c.z[i] + (dx / l) * u * w * 2.2); uv.push(u * w * 2.2, run * 0.8); }
      }
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < nx; k++) { const a = base + i * (nx + 1) + k; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.add(new THREE.Mesh(g, fallMaterial()), 2).frustumCulled = false;
  }

  /** Soft camera-facing puffs. kind: 0 drifting mist, 1 spray, 2 chimney smoke, 3 eruption plume */
  private billows(marks: Landmarks, rich: boolean) {
    const { hf } = this, L = hf.layout, P: number[] = [], K: number[] = [];
    const put = (x: number, y: number, z: number, size: number, kind: number, seed = Math.random()) => { P.push(x, y, z, size); K.push(kind, seed); };
    const near = (v: number[], z: number[], t: number) => { let i = 0; while (i < z.length - 2 && z[i + 1] < t) i++; return v[i]; };
    for (const f of L.fallsZ) for (const c of L.channels) {
      if (c.z[0] > f - 4 || c.z[c.z.length - 1] < f + 4) continue;
      const drop = hf.level(f - 3) - hf.level(f + 4), n = Math.round((rich ? 10 : 5) * (1 + drop / 14)), x = near(c.x, c.z, f + 5), y = hf.level(f + 5);
      for (let i = 0; i < n; i++) put(x + (Math.random() - 0.5) * 13, y + 0.5 + Math.random() * drop * 0.24, f + 4 + Math.random() * 8, 3.5 + drop * 0.17 * (0.6 + Math.random()), 1);
    }
    for (const [cx, cz, rx, rz, y] of L.lakes) for (let i = 0; i < (rich ? 26 : 10) * (rx / 158); i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.95; put(cx + Math.cos(a) * rx * r, y + 1.5 + Math.random() * 4, cz + Math.sin(a) * rz * r, 24 + Math.random() * 26, 0); }
    for (const c of L.channels) for (let i = 3; i < c.z.length; i += rich ? 9 : 20) put(c.x[i], hf.level(c.z[i]) + 2, c.z[i], 13 + Math.random() * 10, 0);
    // fog pooled in mountain valleys, cloud drifting past the World Tree and along the escarpment
    for (const [x, y, z] of L.mist.slice(0, rich ? 150 : 60)) put(x, y + 10 + Math.random() * 18, z, 34 + Math.random() * 30, 0);
    for (let i = 0; i < (rich ? 26 : 10); i++) { const a = Math.random() * 6.28, r = 48 + Math.random() * 60; put(L.elven[0] + Math.cos(a) * r, L.elven[2] + 34 + Math.random() * 40, L.elven[3] + Math.sin(a) * r, 26 + Math.random() * 22, 0); }
    for (const c of L.cascades) for (let i = 4; i < c.x.length; i += 5) if (c.y[i - 4] - c.y[i] > 1.2) put(c.x[i], c.y[i] + 0.6, c.z[i], 1.5 + c.w * 0.6, 1);
    for (let i = 0; i < (rich ? 9 : 4); i++) put(L.cove[0] + (Math.random() - 0.5) * 90, L.cove[1] + 2 + Math.random() * 3, L.cove[2] - 20 - Math.random() * 50, 14 + Math.random() * 14, 0);
    for (let x = -700; x < 480; x += rich ? 34 : 80) put(x, hf.height(x, 250) + 10 + Math.random() * 16, 232 + Math.random() * 40, 34 + Math.random() * 26, 0);
    for (const s of marks.smoke) for (let i = 0; i < 5; i++) put(s.x, s.y, s.z, 1, 2, i / 5 + Math.random() * 0.05);
    const [vx, vz, , vy] = L.volcano;
    for (let i = 0; i < (rich ? 46 : 22); i++) put(vx + (Math.random() - 0.5) * 34, vy + 4, vz + (Math.random() - 0.5) * 34, 1, 3, i / (rich ? 46 : 22));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(K), 2)); g.instanceCount = K.length / 2;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...G, tScene: { value: this.pipe.copy.texture }, uRes: { value: this.pipe.resolution } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aP; attribute vec2 aK; varying vec3 vP; varying vec2 vU; varying vec4 vK; varying float vV, vB; uniform float uTime; uniform vec3 uWind;
        void main(){ vec3 p = aP.xyz; float s = aP.w, a = 1., t;
          if (aK.x < .5) { p.xz += vec2(sin(uTime * .05 + aK.y * 40.), cos(uTime * .043 + aK.y * 70.)) * 9.; a = .12 * (1. - .55 * smoothstep(160., 700., distance(p, cameraPosition))); }
          else if (aK.x < 1.5) { t = fract(uTime * .16 + aK.y * 7.); p.y += t * s * .8; s *= .7 + t * .7; a = .20 * sin(t * 3.14159); }
          else if (aK.x < 2.5) { t = fract(uTime * .055 + aK.y); p += vec3(uWind.x * 5., 9., uWind.y * 5.) * t; p.xz += sin(vec2(t * 9. + aK.y * 30., t * 7.)) * .4 * t; s = .5 + 2.6 * t; a = .34 * smoothstep(0., .08, t) * (1. - t); }
          else { t = fract(uTime * .012 + aK.y); p += vec3(uWind.x * 330. * t * t, 300. * sqrt(t) , uWind.y * 330. * t * t); p.xz += (fract(aP.xz * 7.3) - .5) * 100. * t; s = 26. + 120. * t; a = .62 * smoothstep(0., .06, t) * pow(1. - t, .8); }
          vK = vec4(aK, a, t); vU = position.xy; vec4 v = viewMatrix * vec4(p, 1.); float r = aK.y * 6.28 + uTime * .03; v.xy += aK.x < .5 ? position.xy * s * vec2(1.9, .52) : mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * s; vP = (inverse(viewMatrix) * v).xyz; vB = aK.x < 1.5 ? vP.y - aP.y : 99.; vV = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec3 vP; varying vec2 vU; varying vec4 vK; varying float vV, vB; uniform sampler2D tScene; uniform vec2 uRes; ${LIT}\n${NOISE_GLSL}\n${FOG_GLSL}\n${TERRAIN_LIGHT_GLSL}
        void main(){ float d = length(vU); if (d > 1.) discard; float n = jFbm(vU * 1.7 + vK.y * 50. + uTime * .05); float body = smoothstep(1., .1, d + (n - .5) * .9) * vK.z; if (body < .003) discard; float soft = vK.x > 2.5 ? 30. : vK.x < .5 ? 30. : 2.;
          vec2 ij = vec2(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), fract(52.9829189 * fract(dot(gl_FragCoord.yx + 17., vec2(.06711056, .00583715)))));
          // average the gap to the scene over a jittered footprint, otherwise every rib of a cliff prints a line into the mist
          vec2 sp = gl_FragCoord.xy / uRes, off = (ij - .5) * (vK.x < .5 ? min(9. / max(vV, 1.), .03) : 0.); float zc = texture2D(tScene, sp).a, gap = clamp((zc - vV) / soft, 0., 1.); if (zc < vV - 1.) discard; if (vK.x < .5) { for (int i = 0; i < 2; i++) { float zs = texture2D(tScene, sp + off).a; if (zs < vV * .75 || zc < vV * .75) zs = zc; gap += clamp((zs - vV) / soft, 0., 1.); off = -off.yx * 1.2; } gap /= 3.; } gap *= gap * (3. - 2. * gap);
          float a = body * gap * smoothstep(.5, min(soft, 14.), vV) * smoothstep(-.5, vK.x < .5 ? 7. : 1.5, vB);
          float s = max(dot(normalize(vP - cameraPosition), uSun), 0.); vec3 albedo = vK.x > 2.5 ? vec3(.30, .27, .26) : vK.x > 1.5 ? vec3(.62) : vec3(.95);
          vec3 c = albedo * (uSunColor * jadeSun(vP) * (.13 + .10 * n + .30 * pow(s, 6.)) + uFogCool * .8 + .01) * (vK.x > .5 && vK.x < 1.5 ? .62 : 1.);
          if (vK.x > 2.5) c += vec3(1.5, .30, .04) * exp(-vK.w * 15.) * (.35 + n) * mix(.35, 1.1, uNight);
          gl_FragColor = vec4(jadeFog(c, cameraPosition, vP), a + (ij.x - .5) / 255.); }`,
    });
    const mesh = this.add(new THREE.Mesh(g, m), 3); mesh.frustumCulled = false;
  }

  private lava() {
    const [x, z, r, y] = this.hf.layout.volcano;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...G }, vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
      fragmentShader: `varying vec3 vP; ${LIT}\n${NOISE_GLSL}\n${FOG_GLSL}
        void main(){ vec2 p = vP.xz * .085; vec2 w = vec2(jFbm(p + uTime * .02), jFbm(p + 7. - uTime * .017)); float n = jFbm(p * 1.4 + w * 2.6), e = abs(jFbm(p * 2.1 + w * 1.5 + 3.) - .47); float hot = smoothstep(.10, .0, e) + smoothstep(.55, .75, n) * .7;
          vec3 c = mix(vec3(.030, .016, .012), vec3(7., 1.35, .10), clamp(hot, 0., 1.)); c += vec3(4.5, 3., .7) * smoothstep(.75, 1.4, hot); c += vec3(.35, .05, .01);
          gl_FragColor = vec4(jadeFog(c, cameraPosition, vP), 1.); }`,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 48).rotateX(-Math.PI / 2), m);
    disc.position.set(x, y, z);
    this.scene.add(disc);
  }

  private portals() {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; varying vec3 vP; void main(){ vU = uv * 2. - 1.; vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
      fragmentShader: `varying vec2 vU; varying vec3 vP; uniform float uTime, uNight;\n${NOISE_GLSL}
        void main(){ float r = length(vU), a = atan(vU.y, vU.x); float sw = a * 1.6 + 5. / (r + .35) - uTime * .9; float n = jFbm(vec2(cos(sw), sin(sw)) * (1.2 + r) + r * 3. - uTime * .25); float arms = smoothstep(.42, .75, n);
          vec3 c = mix(vec3(.02, .22, .34), vec3(.25, 1.5, 1.8), arms) + vec3(.7, 1.6, 1.8) * smoothstep(.80, 1., r) * .8 + vec3(1.2, 1.9, 2.) * pow(max(1. - r * 1.6, 0.), 3.);
          gl_FragColor = vec4(c * mix(1., 1.25, uNight), smoothstep(1., .96, r) * (.62 + .35 * arms)); }`,
    });
    for (const [, x, y, z] of this.hf.layout.portals) { const d = this.add(new THREE.Mesh(new THREE.CircleGeometry(2.5, 48), m), 4); d.position.set(x, y + 3.05, z); }
  }

  /** the wizard tower's floating focus with orbiting rings */
  private crystal(top: THREE.Vector3) {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 3.4, 4.6), fog: false }), gold = new THREE.MeshStandardMaterial({ color: 0xd9ac4c, metalness: 0.9, roughness: 0.3 });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.7).scale(1, 1.9, 1), glow);
    core.position.copy(top).y += 5.5; this.scene.add(core); this.spin.push(core);
    [4.6, 5.8].forEach((r, i) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 8, 64), gold); t.position.copy(core.position); t.rotation.x = 1.1 + i * 0.7; this.scene.add(t); this.spin.push(t); });
  }

  update(time: number, dt: number) {
    this.spin.forEach((o, i) => { o.rotation.y += dt * (i ? 0.35 * (i % 2 ? 1 : -1) : 0.5); if (i) o.rotation.x += dt * 0.12; else o.position.y += Math.cos(time * 0.8) * dt * 0.35; });
  }
}
