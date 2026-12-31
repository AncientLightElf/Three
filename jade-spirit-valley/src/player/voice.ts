import type { Soundscape } from '../core/audio';

export interface Line { id: string; jp: string; ro: string; tr: string; at: number; len: number }

/** Spoken lines from one audio sprite, with a caption for each. Works silently until sound has been unlocked. */
export class Voice {
  private buffer?: AudioBuffer;
  private playing?: AudioBufferSourceNode;
  private until = 0;
  private last = new Map<string, string>();
  private box = document.createElement('div');

  private constructor(private lines: Map<string, Line>, private url: string, private sound: Soundscape) {
    this.box.id = 'caption'; this.box.setAttribute('role', 'status'); this.box.innerHTML = '<b lang="ja"></b><i></i><span></span>';
    document.body.append(this.box);
  }

  static async load(base: string, sound: Soundscape) {
    const r = await fetch(`${base}elf_lines.json`);
    if (!r.ok) throw new Error('elf_lines.json');
    return new Voice(new Map(((await r.json()) as Line[]).map((l) => [l.id, l])), `${base}elf_voice.mp3`, sound);
  }

  /** after a user gesture: fetch and decode in the background */
  async start() {
    const c = this.sound.ctx;
    if (c && !this.buffer) this.buffer = await fetch(this.url).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).catch(() => undefined);
  }

  get busy() { return performance.now() < this.until; }

  /** picks one of the lines, never the same twice in a row; returns it, or nothing while she is still speaking */
  say(ids: string[], interrupt = false): Line | undefined {
    if (this.busy && !interrupt) return;
    const key = ids[0], pool = ids.filter((i) => i !== this.last.get(key)), l = this.lines.get((pool.length ? pool : ids)[Math.floor(Math.random() * (pool.length || ids.length))]);
    if (!l) return;
    this.last.set(key, l.id); this.stop(); this.until = performance.now() + l.len * 1000 + 250;
    const c = this.sound.ctx;
    if (this.buffer && c) { const s = (this.playing = new AudioBufferSourceNode(c, { buffer: this.buffer })); s.connect(new GainNode(c, { gain: 1.25 })).connect(this.sound.out); s.start(0, Math.max(0, l.at - 0.02), l.len + 0.08); }
    const [jp, ro, tr] = this.box.children; jp.textContent = l.jp; ro.textContent = l.ro; tr.textContent = l.tr;
    this.box.classList.add('show'); clearTimeout(this.timer); this.timer = setTimeout(() => this.box.classList.remove('show'), Math.max(1700, l.len * 1000 + 900));
    return l;
  }
  private timer?: ReturnType<typeof setTimeout>;

  stop() { try { this.playing?.stop(); } catch { /* already ended */ } this.playing = undefined; this.until = 0; }
}
