import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Soundscape } from '../core/audio';
import type { Spells } from '../fx/spells';
import type { Mate, Pose } from '../net/party';
import { Character, type Motion } from '../player/character';
import { Companions } from '../world/companions';
import { Stage, type Cue, type Kit } from './kit';
import { Trail } from './trail';

const DRAWN = 260, EFFECTS = 60;
const SILENT = { swing() {}, knock() {}, flame() {}, chime() {} } as unknown as Soundscape;

/** The hero of another player, moved by what that player sends ten times a second. */
class Guest {
  readonly p = new THREE.Vector3();
  body?: { hero: string; c: Character; kit: Kit; trail: Trail; clips: Map<string, { cues: Cue[]; loop: boolean }> };
  private loading = '';
  private yaw = 0;
  private motion: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };
  private speed = 0;
  private placed = false;
  private move = '';
  private moveTime = 0;
  private cueAt = 0;
  private stage: Stage;
  private with: Companions;

  constructor(readonly mate: Mate, private scene: THREE.Scene, private assets: Assets, private kits: Kit[], spells: Spells, private floor: (x: number, z: number) => number) { this.stage = new Stage(spells, SILENT, () => {}); this.with = new Companions(scene, assets, floor); }

  private async dress(hero: string) {
    const kit = this.kits.find((k) => k.id === hero);
    if (!kit || this.loading === hero) return;
    this.loading = hero;
    const c = await Character.load(this.assets, hero, true);
    if (this.loading !== hero) return;
    this.undress();
    const clips = new Map<string, { cues: Cue[]; loop: boolean }>([...kit.combo, ...kit.arts, ...kit.emotes].map((m) => [m.clip, { cues: m.cues, loop: 'loop' in m && !!m.loop }]));
    this.body = { hero, c, kit, trail: new Trail(c, kit, this.scene), clips }; this.move = ''; this.scene.add(c.root);
  }

  private undress() { if (!this.body) return; this.scene.remove(this.body.c.root); this.body.c.dispose(); this.body.trail.dispose(); this.body = undefined; }
  remove() { this.loading = '-'; this.undress(); this.with.remove(); }

  update(dt: number, eye: THREE.Vector3) {
    const { pose } = this.mate;
    if (!pose) return;
    if (this.body?.hero !== pose.hero) void this.dress(pose.hero).catch((e) => console.warn('guest', e));
    this.follow(dt, pose);
    if (!this.body) return;
    const { c, trail, kit } = this.body, away = eye.distanceTo(this.p), seen = away < DRAWN;
    c.root.visible = seen; c.root.position.copy(this.p); c.root.rotation.y = this.yaw;
    const owner = { p: this.p, yaw: this.yaw, speed: this.speed, ride: pose.ride, pet: pose.pet };
    if (seen) { this.with.update(dt, owner); this.with.carry(c, owner); } else this.with.remove();
    if (!seen) { trail.update(dt, false); return; }
    if (!this.mate.relayed) this.act(pose, away < EFFECTS);
    if (this.mate.speaking) c.face?.talk(0.25);
    c.update(dt, this.motion);
    trail.update(dt, !!c.move && (kit.combo.some((s) => s.clip === c.move) || kit.arts.some((a) => a.clip === c.move)));
  }

  /** glide towards the last known place; jump there after a portal */
  private follow(dt: number, pose: Pose) {
    const m = this.motion, slow = this.mate.relayed, k = 1 - Math.exp(-dt * (slow ? 0.9 : 10));
    _to.set(pose.x, pose.y, pose.z);
    const left = this.p.distanceTo(_to);
    if (!this.placed || left > (slow ? 70 : 12)) { this.p.copy(_to); this.yaw = pose.yaw; this.placed = true; } else this.p.lerp(_to, k);
    if (slow && !pose.swimming) this.p.y = Math.max(this.p.y, Math.min(this.floor(this.p.x, this.p.z), Math.max(pose.y, this.p.y) + 3)); // the way in between is a guess
    const d = (slow && left > 1 ? Math.atan2(_to.x - this.p.x, _to.z - this.p.z) : pose.yaw) - this.yaw; this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (slow ? 1 - Math.exp(-dt * 5) : k);
    const speed = (this.speed = slow ? (left > 0.3 ? Math.min(pose.ride ? 20 : 7, left * 0.9) : 0) : pose.speed);
    if (slow) { m.jumped = m.landed = false; m.grounded = true; m.vy = 0; m.speed = pose.ride ? 0 : speed; m.swimming = pose.swimming; return; }
    m.jumped = m.grounded && !pose.grounded && pose.vy > 1; m.landed = !m.grounded && pose.grounded;
    m.speed = pose.ride ? 0 : pose.speed; m.vy = pose.vy; m.grounded = pose.grounded; m.swimming = pose.swimming;
  }

  private act(pose: Pose, effects: boolean) {
    const { c, clips } = this.body!, clip = clips.get(pose.move);
    if (pose.move !== this.move || pose.moveTime < this.moveTime - 0.3) {
      if (clip && (pose.move !== this.move || !clip.loop)) { const again = pose.move === this.move && c.move === pose.move; if (!again) c.play(pose.move, clip.loop); c.seek(again ? pose.moveTime : 0); this.cueAt = c.moveTime; } else if (!clip) c.stop();
    }
    this.move = pose.move; this.moveTime = pose.moveTime;
    if (!c.move || !clip) return;
    const t = c.moveTime, from = this.cueAt;
    this.cueAt = t; this.stage.yaw = this.yaw; this.stage.feet.copy(c.root.position);
    if (effects) for (const [at, run] of clip.cues) if (t >= from ? at > from && at <= t : at > from || at <= t) run(this.stage);
  }
}

/** Everybody else in this world. */
export class Guests {
  readonly all = new Map<string, Guest>();
  constructor(private scene: THREE.Scene, private assets: Assets, private kits: Kit[], private spells: Spells, private floor: (x: number, z: number) => number) {}

  update(dt: number, mates: Mate[], eye: THREE.Vector3) {
    for (const [tab, g] of this.all) if (!mates.includes(g.mate) || !g.mate.here) { g.remove(); this.all.delete(tab); }
    for (const m of mates) {
      if (!m.here || !m.pose) continue;
      if (!this.all.has(m.tab)) this.all.set(m.tab, new Guest(m, this.scene, this.assets, this.kits, this.spells, this.floor));
      this.all.get(m.tab)!.update(dt, eye);
    }
  }
}
const _to = new THREE.Vector3();
