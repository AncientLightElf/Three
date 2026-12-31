import type { Heightfield } from '../world/heightfield';
import { NAME, PEAK } from '../world/qingyun';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string, html = '') => {
  const e = document.createElement(tag);
  e.id = id; e.innerHTML = html;
  document.body.append(e);
  return e;
};
const MAP = 1024;
type Ctx = CanvasRenderingContext2D;

/** Minimap, world map, clock, place names and the portal menu. */
export class Hud {
  private mini = el('canvas', 'minimap');
  private clock = el('button', 'clock', '<i></i><span></span>');
  private place = el('p', 'place');
  private world = el('div', 'world', '<canvas></canvas>');
  private menu = el('div', 'portal', '<h2>Portal</h2><ul></ul><button>Tetap di sini</button>');
  private fade = el('div', 'fade');
  private map: HTMLCanvasElement;
  private zone = '';
  private zones: { n: string; x: number; z: number; r: number }[];
  onFast?: () => void;
  onZone?: (name: string) => void;
  mapOpen = false;
  menuOpen = false;

  constructor(private hf: Heightfield) {
    const L = hf.layout, z = (n: string, x: number, zz: number, r: number) => ({ n, x, z: zz, r });
    this.mini.width = this.mini.height = 176 * Math.min(2, devicePixelRatio);
    this.map = this.render();
    this.zones = [
      z('Desa Giok', L.village[0], L.village[1], 60), z('Kota Aldermoor', L.medieval[0], L.medieval[1], 105), z('Pelabuhan Teluk Timur', L.town[0], L.town[1], 100),
      z('Gunung Api', L.volcano[0], L.volcano[1], 150), z('Danau Langit', L.lakes[0][0], L.lakes[0][1], 190), z('Telaga Barat', L.lakes[1][0], L.lakes[1][1], 110),
      z('Paviliun Tebing', L.pavilion[0], L.pavilion[2], 32), z('Gua Kristal', L.cave[0], L.cave[2], 26), z('Puncak Pegunungan', L.summit[0], L.summit[2], 45),
      z(NAME, PEAK[0], PEAK[1], 48), ...L.fields.map((f) => z('Sawah Muara', f[0], f[1], 80)), z('Ladang Barat', L.farms[0][0], L.farms[0][1], 70), z('Ladang Timur', L.farms[1][0], L.farms[1][1], 65),
    ];
    this.clock.title = 'Percepat waktu (T)';
    this.clock.setAttribute('aria-label', 'Percepat waktu');
    this.clock.onclick = () => this.onFast?.();
    this.mini.onclick = this.world.onclick = () => this.toggleMap();
  }

  /** shaded relief drawn from the same data the terrain uses */
  private render() {
    const { hf } = this, L = hf.layout, cv = document.createElement('canvas');
    cv.width = cv.height = MAP;
    const cx = cv.getContext('2d')!, im = cx.createImageData(MAP, MAP), d = im.data, s = L.size / MAP;
    const mix = (c: number[], o: number[], t: number) => c.map((v, q) => v + (o[q] - v) * t);
    for (let j = 0, k = 0; j < MAP; j++)
      for (let i = 0; i < MAP; i++, k += 4) {
        const x = -hf.half + i * s, z = -hf.half + j * s, h = hf.height(x, z);
        let c: number[];
        if (hf.water(x, z) > -99) { const t = h < 0 ? Math.min(1, -h / 22) : 0.25; c = mix([70, 150, 160], [25, 75, 110], t); }
        else {
          const gx = hf.height(x + 3, z) - hf.height(x - 3, z), gz = hf.height(x, z + 3) - hf.height(x, z - 3), sl = Math.hypot(gx, gz) / 6;
          c = mix([150, 160, 98], [76, 102, 54], hf.maskAt(x, z, 2));
          if (sl > 0.75) c = mix(c, [138, 132, 122], Math.min(1, (sl - 0.75) * 2.2));
          if (h < 4) c = [222, 203, 158];
          const vr = Math.hypot(x - L.volcano[0], z - L.volcano[1]);
          if (vr < 175) c = mix(c, [62, 55, 54], Math.min(1, (175 - vr) / 45));
          if (vr < 50) c = [255, 128, 32];
          if (hf.farmAt(x, z, 1) > 0.4) c = [136, 98, 62];
          if (hf.farmAt(x, z, 0) > 0.4) c = [126, 168, 158];
          if (hf.maskAt(x, z, 0) > 0.4) c = [226, 204, 158];
          const lit = Math.max(0.42, Math.min(1.35, 1.04 - (gx * 0.5 + gz * 0.35) * 0.11));
          c = c.map((v) => v * lit);
        }
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    cx.putImageData(im, 0, 0);
    return cv;
  }

  private at = (v: number, n: number) => ((v + this.hf.half) / this.hf.layout.size) * n;

  toggleMap(open = !this.mapOpen) { this.mapOpen = open; this.world.classList.toggle('open', open); }

  update(x: number, z: number, heading: number, camYaw: number, time: string, hours: number, fast: boolean) {
    const g = this.mini.getContext('2d')!, w = this.mini.width, scale = (w / 420) * (this.hf.layout.size / MAP);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1d4a5c'; g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2); g.rotate(camYaw); g.scale(scale, scale); g.translate(-this.at(x, MAP), -this.at(z, MAP));
    g.drawImage(this.map, 0, 0);
    g.fillStyle = '#66e6ff';
    for (const p of this.hf.layout.portals) { g.beginPath(); g.arc(this.at(p[1], MAP), this.at(p[3], MAP), (w * 0.02) / scale, 0, 7); g.fill(); }
    this.arrow(g, w / 2, w / 2, camYaw - heading, w / 176);
    this.clock.lastElementChild!.textContent = time;
    this.clock.classList.toggle('night', hours < 6 || hours > 18);
    this.clock.classList.toggle('fast', fast);
    const hit = this.zones.filter((o) => Math.hypot(o.x - x, o.z - z) < o.r).sort((a, b) => a.r - b.r)[0]?.n ?? '';
    if (hit !== this.zone) { this.zone = hit; if (hit) { this.say(hit); this.onZone?.(hit); } }
    if (this.mapOpen) this.drawWorld(x, z, heading);
  }

  say(text: string) {
    this.place.textContent = text;
    this.place.classList.remove('show');
    void this.place.offsetWidth; // restart the animation
    this.place.classList.add('show');
  }

  private arrow(g: Ctx, x: number, y: number, a: number, s: number) {
    g.setTransform(1, 0, 0, 1, x, y); g.rotate(Math.PI + a); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.6); g.lineTo(-6, 7); g.closePath();
    g.fillStyle = '#fff4d8'; g.strokeStyle = '#14201a'; g.lineWidth = 1.6; g.fill(); g.stroke();
  }

  private drawWorld(x: number, z: number, heading: number) {
    const c = this.world.querySelector('canvas')!, n = Math.round(c.clientWidth * Math.min(2, devicePixelRatio)) || 800, k = n / 900;
    if (c.width !== n) c.width = c.height = n;
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.map, 0, 0, n, n);
    g.strokeStyle = 'rgb(12 20 16 / .8)'; g.lineJoin = 'round'; g.lineWidth = 1.5 * k; g.fillStyle = '#66e6ff';
    for (const p of this.hf.layout.portals) { g.beginPath(); g.arc(this.at(p[1], n), this.at(p[3], n), 5 * k, 0, 7); g.fill(); g.stroke(); }
    g.font = `${17 * k}px Georgia, serif`; g.textAlign = 'center'; g.lineWidth = 4 * k; g.fillStyle = '#fff4d8';
    for (const o of new Map(this.zones.map((v) => [v.n, v])).values()) {
      const px = Math.min(n - 90 * k, Math.max(90 * k, this.at(o.x, n))), py = this.at(o.z, n) - 14 * k;
      g.strokeText(o.n, px, py); g.fillText(o.n, px, py);
    }
    this.arrow(g, this.at(x, n), this.at(z, n), -heading, 1.5 * k);
  }

  openPortal(from: number, go: (i: number) => void, close: () => void) {
    this.menuOpen = true;
    const ul = this.menu.querySelector('ul')!, end = (f: () => void) => { this.menuOpen = false; this.menu.classList.remove('open'); f(); };
    ul.replaceChildren(...this.hf.layout.portals.flatMap((p, i) => {
      if (i === from) return [];
      const li = document.createElement('li'), b = document.createElement('button');
      b.textContent = p[0]; b.onclick = () => end(() => go(i));
      li.append(b);
      return [li];
    }));
    this.menu.querySelector<HTMLButtonElement>(':scope > button')!.onclick = () => end(close);
    this.menu.classList.add('open');
    ul.querySelector('button')?.focus({ preventScroll: true });
  }

  async flash(f: () => void) {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    this.fade.classList.add('on');
    await wait(420); f(); await wait(160);
    this.fade.classList.remove('on');
  }
}
