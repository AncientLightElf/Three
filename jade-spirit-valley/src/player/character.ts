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
