import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Colliders } from '../world/colliders';

/** Third-person orbit with shoulder offset, obstacle avoidance and a mild sprint FOV. */
export class OrbitCamera {
  yaw = 0;
  pitch = -0.12;
  dist = 4.6;
  /** steps back for a mount */
  extra = 0;
  /** the place of a filmed scene: yaw, distance, pitch; looking around ends it */
  film?: { yaw: number; dist: number; pitch: number };
  private filming = 0;
  private cut = false;
  private scene = { yaw: 0, dist: 4.6, pitch: 0 };
  private cur = 4.6;
  private focus = new THREE.Vector3();
  private shock = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(readonly cam: THREE.PerspectiveCamera, private c: Colliders) {}

  shake(power: number) { if (!this.calm) this.shock = Math.min(1, this.shock + power); }

  snap(eye: THREE.Vector3) { this.focus.copy(eye); this.cur = this.dist; }

  update(dt: number, input: Input, eye: THREE.Vector3, speed: number) {
    const l = input.takeLook(), z = input.takeZoom();
    this.yaw -= l.x; this.pitch = THREE.MathUtils.clamp(this.pitch - l.y, -1.25, 0.95);
    this.dist = THREE.MathUtils.clamp(this.dist * 1.12 ** z, 1.6, 11);
    const k = 1 - Math.exp(-dt * 16);
    this.focus.x += (eye.x - this.focus.x) * k; this.focus.z += (eye.z - this.focus.z) * k; this.focus.y += (eye.y - this.focus.y) * (1 - Math.exp(-dt * 10));
    if (this.focus.distanceToSquared(eye) > 9) this.focus.copy(eye);
    if (!this.film) this.cut = false; else if (this.calm || Math.hypot(l.x, l.y) > 0.012) this.cut = true;
    const on = this.film && !this.cut; this.filming += ((on ? 1 : 0) - this.filming) * (1 - Math.exp(-dt * (on ? 3.2 : 4.5)));
    if (on) this.scene = { ...this.film! }; const f = this.filming < 0.002 ? 0 : this.filming, d = this.scene.yaw - this.yaw;
    const yaw = this.yaw + Math.atan2(Math.sin(d), Math.cos(d)) * f, pitch = this.pitch + (this.scene.pitch - this.pitch) * f, away = this.dist + (this.scene.dist - this.dist) * f, cp = Math.cos(pitch);
    _d.set(Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp);
    _o.set(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(0.32 * Math.min(1, this.dist / 4) * (1 - f)).add(this.focus);
    const free = Math.max(0.6, this.c.sight(_o, _d, away + this.extra + 0.3) - 0.3);
    this.cur = free < this.cur ? free : this.cur + (free - this.cur) * (1 - Math.exp(-dt * 4));
    const p = this.cam.position.copy(_o).addScaledVector(_d, this.cur), w = this.c.water(p), g = this.c.ground(p);
    p.y = Math.max(p.y, g + 0.25, w > -99 ? w + 0.28 : -1e9);
    this.cam.lookAt(_o);
    if (this.shock > 0.01) {
      this.shock *= Math.exp(-dt * 6); const t = performance.now() / 1000, a = this.shock * this.shock * 0.045;
      this.cam.rotateX(Math.sin(t * 71) * a); this.cam.rotateY(Math.sin(t * 59 + 1) * a); this.cam.rotateZ(Math.sin(t * 47 + 2) * a * 0.6);
    }
    const fov = 56 + 7 * THREE.MathUtils.smoothstep(speed, 3.4, 6.6) + (this.cam.aspect < 1 ? 14 : 0);
    if (Math.abs(this.cam.fov - fov) > 0.02) { this.cam.fov += (fov - this.cam.fov) * (1 - Math.exp(-dt * 5)); this.cam.updateProjectionMatrix(); }
  }
}
const _d = new THREE.Vector3(), _o = new THREE.Vector3();
