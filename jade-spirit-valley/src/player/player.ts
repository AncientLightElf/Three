import * as THREE from 'three';
import type { Input } from '../core/input';
import type { Colliders, Contact } from '../world/colliders';
import type { Character, Motion } from './character';

const R = 0.32, H = 1.72, WALK = 2.3, SPRINT = 6.6, GRAVITY = 19, JUMP = 7.1, STEP_DOWN = 0.42;
const MAX_GRADE = 1.25;

export class Player {
  /** feet */
  readonly p = new THREE.Vector3();
  readonly v = new THREE.Vector3();
  yaw = 0;
  readonly motion: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };
  atBorder = false;
  /** 0..1, scales walking while a move is being performed */
  pace = 1;
  /** multipliers granted by items */
  haste = 1;
  spring = 1;
  /** water above the feet, negative on dry land */
  depth = -1;
  private coyote = 0;
  private buffer = 0;
  private lift = 0;

  constructor(private c: Colliders, private limit: number) {}

  place(x: number, z: number, yaw = 0, y = this.c.hf.height(x, z)) { this.p.set(x, y + 0.05, z); this.v.set(0, 0, 0); this.yaw = yaw; }

  update(dt: number, input: Input, camYaw: number) {
    const m = this.motion, { x, y } = input.move, amount = Math.hypot(x, y), sprint = input.sprint && amount > 0.5;
    m.jumped = m.landed = false;
    const s = Math.sin(camYaw), c = Math.cos(camYaw), dx = -s * y + c * x, dz = -c * y - s * x;
    let top = (sprint ? SPRINT : WALK * (0.35 + 0.65 * amount)) * (amount > 0.05 ? this.pace * this.haste : 0);
    const depth = (this.depth = this.c.water(this.p) - this.p.y);
    m.swimming = depth > 1.12;
    if (m.swimming) top *= 0.42; else if (depth > 0.35) top *= 1 - 0.4 * Math.min(1, depth);
    const acc = m.grounded ? (amount > 0.05 ? 11 : 14) : m.swimming ? 4 : 2.4, k = 1 - Math.exp(-acc * dt);
    this.v.x += (dx * top - this.v.x) * k; this.v.z += (dz * top - this.v.z) * k;
    if (amount > 0.05) { let d = Math.atan2(dx, dz) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * (m.grounded ? 12 : 5))); }

    this.coyote = m.grounded ? 0.12 : this.coyote - dt;
    this.buffer = input.takeJump() ? 0.14 : this.buffer - dt;
    if (m.swimming) this.v.y += ((depth - 1.32) * 7 - this.v.y * 3.2) * dt + (this.buffer > 0 ? 1.6 : 0);
    else {
      this.v.y -= GRAVITY * dt;
      if (this.buffer > 0 && this.coyote > 0) { this.v.y = JUMP * this.spring; this.buffer = this.coyote = 0; m.jumped = true; m.grounded = false; }
    }
    if (this.v.y < -45) this.v.y = -45;

    const was = m.grounded, n = Math.max(1, Math.ceil((this.v.length() * dt) / 0.16)), h = dt / n, contact: Contact = { grounded: false, normalY: 0 };
    const y0 = this.p.y;
    for (let i = 0; i < n; i++) {
      this.p.addScaledVector(this.v, h);
      this.c.resolve(this.p, R, H, contact);
      this.terrain(was && this.v.y <= 0, contact);
    }
    if (contact.grounded && this.v.y < 0) this.v.y = 0;
    m.grounded = contact.grounded && this.v.y <= 0.01 && !m.swimming;
    m.landed = m.grounded && !was;
    this.atBorder = Math.max(Math.abs(this.p.x), Math.abs(this.p.z)) > this.limit - 14;
    this.p.x = THREE.MathUtils.clamp(this.p.x, -this.limit, this.limit); this.p.z = THREE.MathUtils.clamp(this.p.z, -this.limit, this.limit);
    m.speed = Math.hypot(this.v.x, this.v.z); m.vy = this.v.y;
    // hide vertical snapping on steps
    if (m.grounded && was) this.lift = THREE.MathUtils.clamp(this.lift + y0 - this.p.y, -0.5, 0.5);
    this.lift *= Math.exp(-dt * 13);
  }

  private terrain(stick: boolean, out: Contact) {
    const g = this.c.ground(this.p);
    if (g === -Infinity) return;
    const gap = this.p.y - g;
    if (gap > (stick && !out.grounded ? STEP_DOWN : 0)) return;
    const n = this.c.hf.normal(this.p.x, this.p.z, _n, 0.8), grade = Math.hypot(n.x, n.z) / n.y;
    if (this.v.y > 0.01 && gap > -0.02) return;
    this.p.y = g;
    if (grade > MAX_GRADE) {
      // too steep to stand on: cancel uphill motion and slide
      const l = Math.hypot(n.x, n.z), ux = n.x / l, uz = n.z / l, into = this.v.x * ux + this.v.z * uz;
      if (into < 3) { this.v.x += ux * (3 - into) * 0.35; this.v.z += uz * (3 - into) * 0.35; }
      this.v.y = Math.max(this.v.y, -9);
      if (grade > 2.2) return;
    }
    out.grounded = true; out.normalY = Math.max(out.normalY, n.y);
    if (this.v.y < 0) this.v.y = 0;
  }

  apply(c: Character) { c.root.position.set(this.p.x, this.p.y + this.lift, this.p.z); c.root.rotation.y = this.yaw; }
  get eye() { return _e.set(this.p.x, this.p.y + this.lift + 1.5, this.p.z); }
}
const _n = new THREE.Vector3(), _e = new THREE.Vector3();
