import * as THREE from 'three';
import type { Assets } from '../core/assets';

type Clip = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land';
const NAMES: Clip[] = ['idle', 'walk', 'run', 'jump', 'fall', 'land'];
export interface Motion { speed: number; grounded: boolean; swimming: boolean; vy: number; jumped: boolean; landed: boolean }

/** ground speed (m/s) at which the clip's feet do not slide */
const WALK = 1.55, RUN = 4.6;

export class Character {
  readonly root = new THREE.Group();
  private mixer!: THREE.AnimationMixer;
  private act = {} as Record<Clip, THREE.AnimationAction>;
  private w: Record<Clip, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0, land: 0 };
  private air = 0;
  private landT = 9;

  static async load(assets: Assets, name: string) {
    const c = new Character(), g = await assets.model(`characters/${name}`);
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      const m = o.material as THREE.MeshStandardMaterial;
      m.metalness = Math.min(m.metalness, 0.4); m.envMapIntensity = 0.9;
    });
    if (name === 'elf') garment(g.scene);
    c.root.add(g.scene);
    c.mixer = new THREE.AnimationMixer(g.scene);
    for (const n of NAMES) {
      const clip = g.animations.find((a) => a.name === n);
      if (!clip) throw new Error(`${name}: clip "${n}" missing`);
      const a = (c.act[n] = c.mixer.clipAction(clip));
      if (n === 'jump' || n === 'land') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0);
    }
    return c;
  }

  update(dt: number, m: Motion) {
    const t: Record<Clip, number> = { idle: 0, walk: 0, run: 0, jump: 0, fall: 0, land: 0 };
    if (m.jumped) this.act.jump.reset().play();
    if (m.landed && this.air > 0.35) { this.landT = 0; this.act.land.reset().play(); }
    this.air = m.grounded || m.swimming ? 0 : this.air + dt;
    this.landT += dt;
    if (m.swimming) { t.walk = Math.min(1, m.speed / 1.2); t.fall = 1 - t.walk; }
    else if (!m.grounded && (this.air > 0.12 || m.vy > 1)) t[m.vy > -1.5 ? 'jump' : 'fall'] = 1;
    else {
      const r = THREE.MathUtils.clamp((m.speed - WALK * 1.25) / (RUN * 0.72 - WALK * 1.25), 0, 1), g = THREE.MathUtils.clamp(m.speed / 0.7, 0, 1);
      t.idle = 1 - g; t.walk = g * (1 - r); t.run = g * r;
      const l = 1 - THREE.MathUtils.smoothstep(this.landT, 0.12, 0.42);
      if (l > 0 && m.speed < 3) { for (const n of NAMES) t[n] *= 1 - l; t.land = l; }
    }
    // keep both gaits in phase
    const walk = this.act.walk, run = this.act.run, dw = walk.getClip().duration, dr = run.getClip().duration;
    const rate = THREE.MathUtils.lerp(m.speed / WALK / dw, m.speed / RUN / dr, t.run / Math.max(1e-3, t.walk + t.run));
    const cyc = THREE.MathUtils.clamp(m.swimming ? 0.7 : rate, 0.35, 2.1);
    walk.timeScale = cyc * dw; run.timeScale = cyc * dr;
    if (this.w.run > this.w.walk) walk.time = (run.time / dr) * dw; else run.time = (walk.time / dw) * dr;
    const k = 1 - Math.exp(-dt * 11);
    for (const n of NAMES) { this.w[n] += (t[n] - this.w[n]) * k; this.act[n].setEffectiveWeight(this.w[n] < 0.002 ? 0 : this.w[n]); }
    this.mixer.update(dt);
  }
}

/** Flared skirt over fitted shorts for the elf, built from the body's own silhouette and skin weights. */
function garment(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const bodies: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) bodies.push(o); });
  const TOP = 1.06, HEM = 0.66, SIDES = 48, ROWS = 9, v = new THREE.Vector3();
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  for (const body of bodies) {
    const g = body.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), ix = g.index!, bones = body.skeleton.bones;
    const find = (s: string) => bones.findIndex((b) => b.name.endsWith(s)), hip = find('Hips'), legL = find('LeftLegUpper'), legR = find('RightLegUpper');
    const ok = (i: number) => { let w = 0; for (let k = 0; k < 4; k++) if ([hip, legL, legR].includes(si.getComponent(i, k))) w += sw.getComponent(i, k); const y = p.getY(i); return w > 0.55 && y < TOP && y > HEM; };
    const pos: number[] = [], nor: number[] = [], col: number[] = [], a: number[] = [], b: number[] = [], idx: number[] = [], map = new Map<number, number>();
    const use = (i: number) => {
      if (!map.has(i)) {
        map.set(i, map.size);
        pos.push(p.getX(i) + n.getX(i) * 0.008, p.getY(i), p.getZ(i) + n.getZ(i) * 0.008); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(0.10, 0.19, 0.16);
        for (let k = 0; k < 4; k++) { a.push(si.getComponent(i, k)); b.push(sw.getComponent(i, k)); }
      }
      return map.get(i)!;
    };
    for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (t.every(ok)) idx.push(...t.map(use)); }
    if (!idx.length) continue;

    // skirt: running maximum of the silhouette per direction, smoothed, then flared
    const verts = [...map.keys()], cx = verts.reduce((s, i) => s + p.getX(i), 0) / verts.length, cz = verts.reduce((s, i) => s + p.getZ(i), 0) / verts.length;
    const hull = Array.from({ length: ROWS }, () => new Float32Array(SIDES).fill(0.08));
    for (const i of verts) { const dx = p.getX(i) - cx, dz = p.getZ(i) - cz, s = Math.round(((Math.atan2(dz, dx) / Math.PI + 1) / 2) * SIDES) % SIDES, r = Math.min(ROWS - 1, Math.floor(((TOP - p.getY(i)) / (TOP - HEM)) * (ROWS - 1))); hull[r][s] = Math.max(hull[r][s], Math.hypot(dx, dz)); }
    for (let r = 1; r < ROWS; r++) for (let s = 0; s < SIDES; s++) hull[r][s] = Math.max(hull[r][s], hull[r - 1][s]);
    const wide = (r: number, s: number) => { let m = 0; for (let k = -3; k <= 3; k++) m += Math.max(...[-1, 0, 1].map((j) => hull[r][(s + k + j + SIDES) % SIDES])); return m / 7; };
    const lx = body.skeleton.boneInverses[legL].clone().invert().elements[12] > body.skeleton.boneInverses[legR].clone().invert().elements[12] ? 1 : -1, base = pos.length / 3;
    for (let r = 0; r < ROWS; r++)
      for (let s = 0; s <= SIDES; s++) {
        const t = r === ROWS - 1 ? 1 : (r / (ROWS - 2)) * 0.945, gold = r === 0 || r > ROWS - 3, q = ((s % SIDES) / SIDES * 2 - 1) * Math.PI, R = wide(r, s % SIDES) + 0.012 + 0.07 * t + 0.012 * t * Math.sin(q * 12), x = Math.cos(q) * R, z = Math.sin(q) * R;
        pos.push(cx + x, TOP - (TOP - HEM) * t, cz + z); v.set(x, 0.12, z).normalize(); nor.push(v.x, v.y, v.z);
        col.push(...(gold ? [0.62, 0.42, 0.14] : [0.13 + 0.05 * t, 0.27 + 0.05 * t, 0.22]));
        const side = THREE.MathUtils.smoothstep(x * lx, -0.1, 0.1), leg = 0.72 * THREE.MathUtils.smoothstep(t, 0.1, 1);
        a.push(hip, legL, legR, 0); b.push(1 - leg, leg * side, leg * (1 - side), 0);
        if (r && s) { const k = base + r * (SIDES + 1) + s; idx.push(k - SIDES - 2, k - 1, k - SIDES - 1, k - SIDES - 1, k - 1, k); }
      }
    const q = new THREE.BufferGeometry();
    for (const [name, data] of [['position', pos], ['normal', nor], ['color', col]] as const) q.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
    q.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a, 4)); q.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b, 4)); q.setIndex(idx);
    const m = new THREE.SkinnedMesh(q, cloth);
    m.bind(body.skeleton, body.bindMatrix); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
    body.parent!.add(m);
  }
}
