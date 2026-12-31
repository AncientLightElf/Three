import * as THREE from 'three';
import type { Soundscape } from '../core/audio';
import type { Character } from './character';
import type { Eyes, Mouth } from './face';
import type { Player } from './player';
import { Trail } from './trail';
import type { Voice } from './voice';

interface Act { clip: string; eyes: Eyes; mouth: Mouth; lines: string[]; at: number; loop?: boolean }
export const EMOTES = {
  dance: { label: 'Menari', clip: 'dance', eyes: 'soft', mouth: 'smile', lines: ['dance1', 'dance2', 'dance3'], at: 0.5, loop: true },
  hair: { label: 'Kibas rambut', clip: 'hair', eyes: 'tease', mouth: 'smirk', lines: ['hair1', 'hair2', 'hair3'], at: 0.95 },
  angry: { label: 'Marah', clip: 'angry', eyes: 'angry', mouth: 'shout', lines: ['angry1', 'angry2', 'angry3', 'angry4'], at: 0.42 },
  shy: { label: 'Malu', clip: 'shy', eyes: 'shy', mouth: 'pout', lines: ['shy1', 'shy2', 'shy3', 'shy4'], at: 0.5 },
  tease: { label: 'Menggoda', clip: 'tease', eyes: 'tease', mouth: 'smirk', lines: ['tease1', 'tease2', 'tease3', 'tease4'], at: 0.4 },
  yandere: { label: 'Yandere', clip: 'yandere', eyes: 'yandere', mouth: 'grin', lines: ['yan1', 'yan2', 'yan3', 'yan4'], at: 1.2 },
} satisfies Record<string, Act & { label: string }>;
export type Emote = keyof typeof EMOTES;

/** per strike: shout, moment the next strike may start, whooshes, ground hits, forward push [from, to, m/s] */
const COMBO = [
  { clip: 'hit1', next: 0.52, swing: [0.24], knock: [], push: [0.2, 0.38, 2.2] },
  { clip: 'hit2', next: 0.62, swing: [0.24], knock: [], push: [0.22, 0.42, 1.2] },
  { clip: 'hit3', next: 0.54, swing: [0.22], knock: [], push: [0.2, 0.36, 3.2] },
  { clip: 'hit4', next: 1.3, swing: [0.3, 0.5, 0.68, 0.94], knock: [1.05], push: [0.3, 0.9, 1.1] },
];
const PLACES: Record<string, string> = { 'Pelabuhan Teluk Timur': 'sea', 'Gunung Api': 'volcano', 'Desa Giok': 'village', 'Kota Aldermoor': 'village', 'Puncak Qingyun': 'peak' };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** Everything the elf does of her own accord or on request: staff combo, forms, gestures, and what she says about it. */
export class Persona {
  private trail: Trail;
  private combo = -1;
  private queued = false;
  private emote?: { name: Emote; said: boolean };
  private clock = 0;
  private calm = 0;
  private fidget = 16;
  private air = 0;
  private swam = false;
  private said = new Map<string, number>();
  private hour = -1;

  constructor(private c: Character, private p: Player, private voice: Voice, private sound: Soundscape, scene: THREE.Scene, private sage: THREE.Vector3) { this.trail = new Trail(c, scene); }

  get active() { return this.c.root.parent !== null; }

  attack() {
    if (!this.ready()) return;
    if (this.combo >= 0) { this.queued = true; return; }
    this.strike(0);
  }

  form() { if (this.ready() && this.c.move !== 'form') { this.reset(); this.c.play('form'); this.c.face?.set('soft', undefined, 6.4); [0.6, 0.9, 1.2, 1.5, 1.9, 2.4, 3.5, 4.8, 5.1].forEach((t) => this.sound.swing(0.7, t)); } }

  express(name: Emote) {
    if (!this.ready()) return;
    const e = EMOTES[name];
    if (this.emote?.name === name && 'loop' in e) { this.reset(); this.c.stop(); return; }
    this.reset(); this.c.play(e.clip, 'loop' in e); this.emote = { name, said: false }; this.calm = 0;
    if (name === 'angry') this.sound.knock(0.42, 0.8);
  }

  /** small talk that fits where and when she is */
  chat(hours: number) {
    if (!this.ready()) return;
    this.calm = 0;
    if (this.p.p.distanceTo(this.sage) < 9) return void this.speak(['emperor'], 'soft');
    this.speak(pick([[daytime(hours)], ['idle1', 'idle2', 'idle3'], ['hair1', 'shy3', 'tease3'], ['day', 'win3']]), pick<Eyes>(['happy', 'soft', 'tease']), 'smile');
  }

  enter(place: string) { const l = PLACES[place]; if (l && this.active) this.once(l, 150, l === 'volcano' ? 'pain' : 'happy', 'smile'); }
  border() { this.once('border', 40, 'soft'); }
  portal() { if (this.active) this.once('portal', 12, 'soft', 'smile'); }
  greet(hours: number) { if (this.active) { this.speak([daytime(hours)], 'happy', 'smile'); this.hour = Math.floor(hours); } }

  /** seconds between repeats keep her from chattering */
  private once(id: string, gap: number, eyes?: Eyes, mouth?: Mouth) { if (this.clock < (this.said.get(id) ?? -1)) return; if (this.speak([id], eyes, mouth)) this.said.set(id, this.clock + gap); }

  private speak(ids: string[], eyes?: Eyes, mouth?: Mouth, interrupt = false) {
    const l = this.voice.say(ids, interrupt);
    if (l) { this.c.face?.talk(l.len); if (eyes || mouth) this.c.face?.set(eyes, mouth, l.len + 0.7); }
    return l;
  }

  private ready() { return this.active && this.p.motion.grounded && !this.p.motion.swimming; }
  private reset() { this.combo = -1; this.queued = false; this.emote = undefined; }

  private strike(i: number) {
    const s = COMBO[i]; this.emote = undefined; this.combo = i; this.queued = false; this.calm = 0; this.c.play(s.clip);
    s.swing.forEach((t, k) => this.sound.swing(0.8 + 0.1 * i + 0.05 * k, t)); s.knock.forEach((t) => this.sound.knock(t, 1.2));
    this.speak([`hit${i + 1}`], 'angry', 'shout', true); this.c.face?.set('angry', 'shout', i === 3 ? 1.3 : 0.7);
  }

  update(dt: number, moving: boolean, facing: number, hours: number) {
    const { c, p } = this, m = p.motion, move = c.move;
    this.clock += dt;
    if (!this.active) { this.reset(); if (move) c.stop(); this.trail.update(dt, false); p.pace = 1; return; }
    // anything but a strike yields to walking; everything yields to the air and the water
    if (move && (!m.grounded || m.swimming || (moving && !move.startsWith('hit')))) { c.stop(); this.reset(); }
    p.pace = this.combo >= 0 ? 0.16 : 1;
    if (this.combo >= 0) {
      const s = COMBO[this.combo], t = c.moveTime, [a, b, v] = s.push;
      if (t > a && t < b) { p.v.x = Math.sin(p.yaw) * v; p.v.z = Math.cos(p.yaw) * v; }
      if (this.queued && t > s.next) { if (this.combo < 3) this.strike(this.combo + 1); else this.queued = false; }
      else if (!c.move) { const end = this.combo === 3; this.reset(); if (end) this.speak(['win1', 'win2', 'win3'], 'happy', 'smile'); }
    } else if (this.emote) {
      const e: Act = EMOTES[this.emote.name];
      if (!c.move) this.emote = undefined;
      else {
        let d = facing - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * (1 - Math.exp(-dt * 7));
        c.face?.set(e.eyes, e.mouth, 0.3);
        if (!this.emote.said && c.moveTime > e.at) { this.emote.said = true; const l = this.voice.say(e.lines, true); if (l) c.face?.talk(l.len); }
      }
    }
    this.trail.update(dt, !!c.move && (c.move.startsWith('hit') || c.move === 'form' || c.move === 'dance'));

    if (m.landed && this.air > 1.05) { this.speak(['land'], 'pain', 'oh', true); c.face?.set('pain', 'oh', 1.4); }
    this.air = m.grounded || m.swimming ? 0 : this.air + dt;
    if (m.swimming && !this.swam) this.once('swim', 45, 'pain', 'oh');
    this.swam = m.swimming;
    const h = Math.floor(hours);
    if (h !== this.hour) { if (this.hour >= 0 && (h === 6 || h === 17 || h === 20)) this.once(daytime(hours), 60, 'soft', 'smile'); this.hour = h; }
    this.calm = moving || c.move || m.swimming ? 0 : this.calm + dt;
    if (this.calm > this.fidget) { this.calm = 0; this.fidget = 18 + Math.random() * 16; if (Math.random() < 0.4) this.express(pick<Emote>(['hair', 'shy', 'tease'])); else this.speak(['idle1', 'idle2', 'idle3'], pick<Eyes>(['soft', 'happy']), 'smile'); }
  }
}
const daytime = (h: number) => (h < 5 || h >= 19.5 ? 'night' : h < 10 ? 'morning' : h < 16.5 ? 'day' : 'evening');
