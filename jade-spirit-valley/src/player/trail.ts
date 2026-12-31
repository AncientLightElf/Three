import * as THREE from 'three';
import type { Character } from './character';

const N = 28, LIFE = 0.26, HEAD = 0.40, BUTT = -1.35;

/** Two ribbons of pale qi drawn by the ends of the staff. */
export class Trail {
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(N * 4 * 3);
  private mesh: THREE.Mesh;
  private level = { value: 0 };
  private now = 0;
  /** newest first: time and the four ribbon edges */
  private past: { t: number; p: Float32Array }[] = [];

  constructor(private c: Character, scene: THREE.Scene) {
    const age = new Float32Array(N * 4 * 2), idx: number[] = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
      const v = (s * N + i) * 2; age.set([i / (N - 1), 0, i / (N - 1), 1], v * 2);
      if (i < N - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aAge', new THREE.BufferAttribute(age, 2)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      uniforms: { uLevel: this.level }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 aAge; varying vec2 vA; void main(){ vA = aAge; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vA; uniform float uLevel; void main(){ float k = pow(1. - vA.x, 1.7) * pow(vA.y, 1.6) * uLevel; gl_FragColor = vec4(mix(vec3(.18, .75, .62), vec3(.95, 1., .86), vA.y * vA.y) * k * .85, k); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 20; scene.add(this.mesh);
  }

  update(dt: number, on: boolean) {
    this.level.value += ((on ? 1 : 0) - this.level.value) * (1 - Math.exp(-dt * (on ? 12 : 7)));
    const staff = this.c.staff;
    if (!staff || this.level.value < 0.01) { this.mesh.visible = false; this.past.length = 0; return; }
    this.now += dt; staff.updateWorldMatrix(true, false);
    const p = new Float32Array(12);
    [HEAD - 0.34, HEAD, BUTT + 0.34, BUTT].forEach((y, i) => _v.set(0, y, 0).applyMatrix4(staff.matrixWorld).toArray(p, i * 3));
    this.past.unshift({ t: this.now, p });
    while (this.past.length > 2 && this.now - this.past[this.past.length - 2].t > LIFE) this.past.pop();
    const h = this.past, last = h.length - 1;
    for (let i = 0, j = 0; i < N; i++) {                                                     // same length in seconds and same smoothness at any frame rate
      const t = this.now - (i / (N - 1)) * LIFE;
      while (j < last - 1 && h[j + 1].t > t) j++;
      const b = h[j], c = h[Math.min(j + 1, last)], a = h[Math.max(j - 1, 0)], d = h[Math.min(j + 2, last)], k = b === c ? 0 : THREE.MathUtils.clamp((b.t - t) / Math.max(b.t - c.t, 1e-5), 0, 1);
      for (let q = 0; q < 12; q++) this.pos[(q < 6 ? 0 : N * 6) + i * 6 + (q % 6)] = 0.5 * (2 * b.p[q] + (c.p[q] - a.p[q]) * k + (2 * a.p[q] - 5 * b.p[q] + 4 * c.p[q] - d.p[q]) * k * k + (3 * b.p[q] - a.p[q] - 3 * c.p[q] + d.p[q]) * k * k * k);
    }
    this.mesh.visible = true; this.geo.attributes.position.needsUpdate = true;
  }
}
const _v = new THREE.Vector3();
