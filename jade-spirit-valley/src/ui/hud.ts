import { G, glyph } from './icons';
import type { Stats } from '../core/account';
import type { Heightfield } from '../world/heightfield';
import { NAME, PEAK } from '../world/qingyun';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string, look: string, html = '') => {
  const e = document.createElement(tag);
  e.id = id; e.className = look; e.innerHTML = html;
  document.body.append(e);
  return e;
};
export const CLOSE = `<button class="close grid size-14 shrink-0 place-items-center rounded-xl bg-linear-to-b from-[#e0584f] to-[#b5322f] text-white ring-2 ring-[#f3a79f]/70 ring-inset hover:brightness-110 small:size-11" aria-label="Close">${glyph(G.close, 'size-8 stroke-3 small:size-6')}</button>`;
const FONT = 'ui-sans-serif, system-ui, Roboto, sans-serif';
export const BEGINNER: Stats = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 };
/** what every player starts with; no rule of the game changes these yet */
export const VITALS = [['HP', 'bg-[#f0604a]', 100], ['MP', 'bg-[#5aa9f5]', 50], ['Hungry', 'bg-gold', 100], ['Thirsty', 'bg-[#5fd8e0]', 100]] as const;
const ORB = 'orb grid size-13 place-items-center rounded-full small:size-10';
/** a value as a ring around its picture; `outer`: a second value as an arc outside it */
const ring = (name: string, colour: string, icon: string, fill: string, outer = '') => {
  const of = (n: string) => VITALS.find(([label]) => label === n)![2], arc = (r: number, stroke: string, width: number, share: number) => `<circle cx="28" cy="28" r="${r}" fill="none" stroke="${stroke}" stroke-width="${width}" pathLength="100" stroke-dasharray="${share} 100" transform="rotate(${r > 23 ? 150 : -90} 28 28)"/>`;
  return `<span role="img" aria-label="${[name, outer].filter(Boolean).map((n) => `${n} ${of(n)}`).join(', ')}" class="relative grid size-14 place-items-center small:size-11"><svg class="absolute inset-0" viewBox="0 0 56 56"><circle cx="28" cy="28" r="20" fill="#2b2f33"/>${arc(20, colour, 4.5, 100)}${outer ? arc(25.5, '#4fd6ec', 3.5, 34) : ''}</svg><svg class="relative size-1/2" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true"><path d="${icon}"/></svg></span>`;
};
const MAP = 1024, MATE = '#7df0b4';
type Ctx = CanvasRenderingContext2D;

interface Goal { n: string; x: number; z: number }

/** Minimap with compass, world map, waypoint, clock, place names, item timers and the portal menu. */
export class Hud {
  private corner = el('div', 'corner', 'fixed top-(--t) left-(--l) w-44 small:w-30 idle:invisible');
  private mini = el('canvas', 'minimap', 'mx-auto block size-40 cursor-pointer rounded-full shadow-lg shadow-black/40 ring-3 ring-[#cfe9e4]/60 small:size-27');
  private clock = el('button', 'clock', 'group absolute -top-1 -left-1 flex min-h-8 items-center gap-1.5 text-sm font-semibold tabular-nums drop-shadow-[0_1px_2px_rgb(0_0_0/.9)] small:text-xs [&.fast]:text-[#ffe25a]', '<i class="size-3 rounded-full bg-gold group-[.night]:bg-transparent group-[.night]:shadow-[inset_-3px_-2px_0_1px_#cfe0f5]"></i><span></span>');
  private spot = el('p', 'where', 'pointer-events-none text-center leading-tight drop-shadow-[0_1px_2px_rgb(0_0_0/.95)]', '<b class="block truncate text-lg font-normal small:text-sm"></b><span class="text-sm tabular-nums small:text-xs"></span>');
  private stats = el('section', 'stats', 'fixed top-(--t) left-[calc(var(--l)+188px)] w-60 bg-black/45 px-3 pt-1 pb-2 small:left-[calc(var(--l)+128px)] small:w-38 small:px-2 small:pb-1.5 idle:invisible', '<p class="flex items-baseline gap-1.5 text-lg leading-snug small:text-sm"><span class="name truncate"></span><span class="lv shrink-0"></span><span class="xp ml-auto shrink-0 text-sm text-[#ffe08a] tabular-nums small:text-[.65rem]"></span></p><i class="mt-0.5 block h-1.5 w-full bg-[#3fc66b]"></i><span class="exp mt-1 block h-1 bg-white/20" role="progressbar" aria-label="EXP"><i class="block h-full bg-[#ffd257]"></i></span>');
  private tools = el('div', 'tools', 'fixed top-[calc(var(--t)+52px)] left-[calc(var(--l)+188px)] flex gap-3 small:top-[calc(var(--t)+50px)] small:left-[calc(var(--l)+128px)] small:gap-2 narrow:w-34 narrow:flex-wrap idle:invisible', [['map-open', 'World map (M)', G.map], ['quest-open', 'Quests (Q)', G.quest], ['shop-open', 'Shop (O)', G.shop], ['info-open', 'Info (K)', G.info], ['home', 'Choose a hero', G.home]].map(([id, label, d]) => `<button id="${id}" class="${ORB} relative" aria-label="${label.replace(/ \(.*/, '')}" title="${label}">${glyph(d)}</button>`).join(''));
  private place = el('p', 'place', 'pointer-events-none fixed top-[24%] left-1/2 -translate-x-1/2 text-4xl whitespace-nowrap text-white opacity-0 drop-shadow-[0_2px_8px_rgb(0_0_0/.7)] small:text-2xl idle:invisible [&.show]:animate-place');
  private world = el('div', 'world', 'veil z-30 hidden place-content-center [&.open]:grid', `<canvas class="size-[min(92vmin,900px)] cursor-crosshair rounded-xl shadow-2xl shadow-black/60 ring-2 ring-[#8fd3d8]/60"></canvas><p class="chip absolute bottom-(--b) left-(--l) max-w-40 rounded-xl px-3 py-2 text-sm">Tap the map to set a waypoint</p><div class="absolute top-(--t) right-(--r)">${CLOSE}</div>`);
  private menu = el('div', 'portal', 'veil z-30 hidden place-items-center [&.open]:grid', '<section class="sheet grid max-h-[94dvh] w-[min(36rem,94vw)] gap-4 overflow-auto p-6 short:gap-3 short:p-5"><h2 class="text-2xl">Travel to</h2><ul class="grid grid-cols-2 gap-2"></ul><button class="stay btn">Stay here</button></section>');
  private fade = el('div', 'fade', 'pointer-events-none fixed inset-0 z-20 bg-[#cdf6ff] opacity-0 transition-opacity duration-400 [&.on]:opacity-100');
  private guide = el('button', 'guide', 'chip fixed top-(--t) left-1/2 hidden min-h-9 -translate-x-1/2 small:left-[56%] narrow:top-[calc(var(--t)+164px)] items-center gap-2 rounded-full pr-4 pl-2.5 text-sm font-semibold whitespace-nowrap tabular-nums narrow:left-(--l) narrow:max-w-[70vw] narrow:translate-x-0 idle:invisible [&.on]:flex', '<svg class="size-5 shrink-0 fill-gold" viewBox="0 0 24 24"><path d="M12 3l6 17-6-4-6 4z"/></svg><span class="truncate"></span><b class="font-medium text-celadon"></b>');
  private timers = el('div', 'buffs', 'pointer-events-none fixed top-[calc(var(--t)+66px)] right-(--r) flex flex-col items-end gap-1.5 text-sm tabular-nums small:top-[calc(var(--t)+54px)] narrow:top-[calc(var(--t)+204px)] idle:invisible');
  private goal?: Goal;
  /** small marks on the minimap: things to gather nearby */
  dots: { p: { x: number; z: number }; back: number }[] = [];
  /** other members of the party */
  mates: { p: { x: number; z: number }; mate: { name: string } }[] = [];
  /** places the player has been to; the others are dim on the world map */
  readonly unlocked = new Set<string>();
  private map: HTMLCanvasElement;
  private zone = '';
  private zones: { n: string; x: number; z: number; r: number }[];
  onFast?: () => void;
  onZone?: (name: string) => void;
  onHome?: () => void;
  onMap?: (open: boolean) => void;
  mapOpen = false;
  menuOpen = false;

  constructor(private hf: Heightfield) {
    const L = hf.layout, z = (n: string, x: number, zz: number, r: number) => ({ n, x, z: zz, r });
    this.mini.width = this.mini.height = 176 * Math.min(2, devicePixelRatio);
    this.map = this.render(); el('div', 'vitals', 'pointer-events-none fixed top-(--t) right-[calc(var(--r)+68px)] z-20 flex gap-3 small:right-[calc(var(--r)+52px)] small:gap-1.5 [body.crafting_&]:z-40 narrow:[body.crafting_&]:hidden narrow:ingame:top-[calc(var(--t)+104px)] narrow:ingame:right-(--r) narrow:ingame:flex-col off:invisible', ring('HP', '#35d07f', G.heart, '#f2584e', 'MP') + ring('Hungry', '#f5c842', G.meat, '#f0c05a') + ring('Thirsty', '#35d07f', G.drop, '#5fe0d8'));
    this.corner.append(this.mini, this.clock, this.spot); 
    this.tools.querySelector<HTMLElement>('#map-open')!.onclick = () => this.toggleMap(true); this.tools.querySelector<HTMLElement>('#home')!.onclick = () => this.onHome?.();
    this.zones = [
      z('Jade Village', L.village[0], L.village[1], 60), z('Aldermoor', L.medieval[0], L.medieval[1], 105), z('East Bay Harbor', L.town[0], L.town[1], 100),
      z('Fire Mountain', L.volcano[0], L.volcano[1], 150), z('Sky Lake', L.lakes[0][0], L.lakes[0][1], 190), z('West Lake', L.lakes[1][0], L.lakes[1][1], 110),
      z('Cliff Pavilion', L.pavilion[0], L.pavilion[2], 32), z('Crystal Cave', L.cave[0], L.cave[2], 26), z('Mountain Summit', L.summit[0], L.summit[2], 45),
      z(NAME, PEAK[0], PEAK[1], 48), ...L.fields.map((f) => z('Delta Paddies', f[0], f[1], 80)), z('West Farmland', L.farms[0][0], L.farms[0][1], 70), z('East Farmland', L.farms[1][0], L.farms[1][1], 65),
    ];
    this.clock.title = 'Speed up time (T)';
    this.clock.setAttribute('aria-label', 'Speed up time');
    this.clock.onclick = () => this.onFast?.();
    // the game's own keys are off while the map is open
    addEventListener('keydown', (e) => { if (this.mapOpen && (e.code === 'KeyM' || e.code === 'Escape')) { e.stopImmediatePropagation(); this.toggleMap(false); } }, true);
    this.mini.onclick = this.guide.onclick = () => this.toggleMap(true);
    this.world.onclick = (e) => { if (e.target === this.world || (e.target as Element).closest('.close')) this.toggleMap(false); };
    this.world.querySelector('canvas')!.onclick = (e) => this.aim(e.offsetX, e.offsetY, (e.target as HTMLElement).clientWidth);
    const [x, zz] = L.spawn, near = [...L.portals].sort((a, b) => Math.hypot(a[1] - x, a[3] - zz) - Math.hypot(b[1] - x, b[3] - zz))[0];
    if (near) this.goal = { n: near[0], x: near[1], z: near[3] };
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

  /** every place on the map and whether it is unlocked */
  get places() { return Object.fromEntries(this.zones.map((z) => [z.n, this.unlocked.has(z.n)])); }

  toggleMap(open = !this.mapOpen) { if (open === this.mapOpen) return; this.mapOpen = open; this.world.classList.toggle('open', open); this.onMap?.(open); }

  /** a tap on the world map: snap to a named place close by, clear the waypoint when it is tapped again */
  private aim(px: number, py: number, size: number) {
    const L = this.hf.layout, x = (px / size) * L.size - this.hf.half, z = (py / size) * L.size - this.hf.half, reach = (30 / size) * L.size;
    const near = (g: Goal) => Math.hypot(g.x - x, g.z - z), hit = [...this.zones, ...L.portals.map(([n, a, , b]) => ({ n, x: a, z: b }))].sort((a, b) => near(a) - near(b))[0];
    if (this.goal && near(this.goal) < reach) this.goal = undefined;
    else this.goal = hit && near(hit) < reach ? { n: hit.n, x: hit.x, z: hit.z } : { n: 'Waypoint', x, z };
  }

/** `exp`: within the level, and what the level takes; `waiting`: rewards to claim */
  player(name = 'Guest', { lv }: Stats, [at, of]: [number, number], waiting: number) {
    const $ = (s: string) => this.stats.querySelector<HTMLElement>(s)!, bar = $('.exp');
    $('.name').textContent = name; $('.lv').textContent = `Lv.${lv}`; $('.xp').textContent = `${at}/${of}`;
    bar.setAttribute('aria-valuenow', String(at)); bar.setAttribute('aria-valuemax', String(of)); (bar.firstElementChild as HTMLElement).style.width = `${(at / of) * 100}%`;
    const quest = document.querySelector<HTMLElement>('#quest-open')!; quest.querySelector('b')?.remove();
    if (waiting) quest.insertAdjacentHTML('beforeend', `<b class="absolute -top-1 -right-1 size-5 rounded-full bg-[#e0584f] text-center text-xs leading-5" aria-label="${waiting} to claim">${waiting}</b>`);
  }
  /** waypoint to a place by its name */
  guideTo(name: string) { const z = this.zones.find((o) => o.n === name) ?? this.hf.layout.portals.map(([n, x, , z]) => ({ n, x, z })).find((o) => o.n === name); if (z) this.goal = { n: z.n, x: z.x, z: z.z }; }

  /** remaining seconds of each active item */
  buffs(list: { name: string; left: number }[]) {
    const text = list.map((b) => `${b.name} ${Math.ceil(b.left)}s`);
    if (text.join('') === this.timers.textContent) return;
    this.timers.replaceChildren(...text.map((t) => { const s = document.createElement('span'); s.className = 'chip rounded-full px-3 py-1'; s.textContent = t; return s; }));
  }

  update(x: number, z: number, heading: number, camYaw: number, time: string, hours: number, fast: boolean) {
    const g = this.mini.getContext('2d')!, w = this.mini.width, scale = (w / 420) * (this.hf.layout.size / MAP);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1d4a5c'; g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2); g.rotate(camYaw); g.scale(scale, scale); g.translate(-this.at(x, MAP), -this.at(z, MAP));
    g.drawImage(this.map, 0, 0);
    g.fillStyle = '#66e6ff';
    for (const p of this.hf.layout.portals) { g.beginPath(); g.arc(this.at(p[1], MAP), this.at(p[3], MAP), (w * 0.02) / scale, 0, 7); g.fill(); }
    g.fillStyle = '#ff8fbd';
    for (const d of this.dots) if (!d.back && Math.abs(d.p.x - x) < 120 && Math.abs(d.p.z - z) < 120) { g.beginPath(); g.arc(this.at(d.p.x, MAP), this.at(d.p.z, MAP), (w * 0.013) / scale, 0, 7); g.fill(); }
    for (const { p } of this.mates) {
      const far = Math.min(Math.hypot(p.x - x, p.z - z) / this.hf.layout.size * MAP * scale, w * 0.44), a = Math.atan2(p.x - x, z - p.z) + camYaw; // at the rim when further away
      g.setTransform(1, 0, 0, 1, w / 2 + Math.sin(a) * far, w / 2 - Math.cos(a) * far); g.beginPath(); g.arc(0, 0, w * 0.034, 0, 7); g.fillStyle = MATE; g.strokeStyle = '#14201a'; g.lineWidth = w * 0.011; g.fill(); g.stroke();
    }
    this.arrow(g, w / 2, w / 2, camYaw - heading, w / 176);
    this.compass(g, w, camYaw);
    this.lead(g, w, x, z, camYaw, scale);
    this.clock.lastElementChild!.textContent = time; this.spot.lastElementChild!.textContent = `${Math.round(x)}, ${Math.round(z)}`;
    this.clock.classList.toggle('night', hours < 6 || hours > 18);
    this.clock.classList.toggle('fast', fast);
    const hit = this.zones.filter((o) => Math.hypot(o.x - x, o.z - z) < o.r).sort((a, b) => a.r - b.r)[0]?.n ?? '';
    if (hit !== this.zone) { this.zone = hit; this.spot.firstElementChild!.textContent = hit || 'Wilderness'; if (hit) { this.unlocked.add(hit); this.say(hit); this.onZone?.(hit); } }
    if (this.mapOpen) this.drawWorld(x, z, heading);
  }

  /** what was just collected, above the quick items; the same thing adds up */
  gain(id: string, picture: string, name: string, n: number) {
    let row = this.gains.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (row) n += Number(row.dataset.n); else { row = document.createElement('div'); row.dataset.id = id; row.className = 'chip flex items-center gap-2 rounded-full py-0.5 pr-3 pl-1.5 text-sm'; this.gains.append(row); }
    row.dataset.n = String(n); row.innerHTML = `${picture}${n ? `+${n} ` : ''}${name}`; clearTimeout(this.fading.get(id)); this.fading.set(id, setTimeout(() => row.remove(), 2600));
  }
  private gains = el('div', 'gains', 'pointer-events-none fixed bottom-[calc(var(--b)+66px)] left-1/2 z-10 grid -translate-x-1/2 justify-items-center gap-1 idle:hidden', '');
  private fading = new Map<string, ReturnType<typeof setTimeout>>();

  say(text: string) {
    this.place.textContent = text;
    this.place.classList.remove('show');
    void this.place.offsetWidth; // restart the animation
    this.place.classList.add('show');
  }

  private arrow(g: Ctx, x: number, y: number, a: number, s: number) {
    g.setTransform(1, 0, 0, 1, x, y); g.rotate(Math.PI + a); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3.6); g.lineTo(-6, 7); g.closePath();
    g.fillStyle = '#eef7f2'; g.strokeStyle = '#14201a'; g.lineWidth = 1.6; g.fill(); g.stroke();
  }

  /** N E S W around the rim; north is up on the world map */
  private compass(g: Ctx, w: number, yaw: number) {
    const r = w * 0.43, s = w / 176;
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4 * s; g.strokeStyle = 'rgb(12 20 16 / .85)';
    'NESW'.split('').forEach((c, i) => {
      const a = yaw + (i * Math.PI) / 2, x = w / 2 + Math.sin(a) * r, y = w / 2 - Math.cos(a) * r;
      g.font = `${i ? 600 : 700} ${(i ? 15 : 20) * s}px ${FONT}`; g.fillStyle = i ? '#eef7f2' : '#ff7d66'; g.strokeText(c, x, y); g.fillText(c, x, y);
    });
  }

  /** the waypoint: a marker on the minimap, or a pointer at its rim, and the arrow with the distance */
  private lead(g: Ctx, w: number, x: number, z: number, yaw: number, scale: number) {
    this.guide.classList.toggle('on', !!this.goal);
    if (!this.goal) return;
    const dx = this.goal.x - x, dz = this.goal.z - z, far = Math.hypot(dx, dz), a = Math.atan2(dx, -dz) + yaw, r = Math.min((far / this.hf.layout.size) * MAP * scale, w * 0.35), s = w / 176;
    if (far < 14) { this.say(`Arrived: ${this.goal.n}`); this.goal = undefined; return; }
    g.setTransform(1, 0, 0, 1, w / 2 + Math.sin(a) * r, w / 2 - Math.cos(a) * r); g.rotate(a); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 5); g.lineTo(-7, 5); g.closePath(); g.fillStyle = '#ffce5c'; g.strokeStyle = '#14201a'; g.lineWidth = 2; g.fill(); g.stroke();
    const [icon, name, away] = this.guide.children as unknown as [SVGElement, HTMLElement, HTMLElement], text = far < 1000 ? `${Math.round(far / 5) * 5} m` : `${(far / 1000).toFixed(1)} km`;
    icon.style.rotate = `${a}rad`;
    if (name.textContent !== this.goal.n) name.textContent = this.goal.n;
    if (away.textContent !== text) away.textContent = text;
  }

  private drawWorld(x: number, z: number, heading: number) {
    const c = this.world.querySelector('canvas')!, n = Math.round(c.clientWidth * Math.min(2, devicePixelRatio)) || 800, k = (n / 900) * Math.max(1, Math.min(1.7, 560 / (c.clientWidth || 560))); // labels stay readable on phones
    if (c.width !== n) c.width = c.height = n;
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.map, 0, 0, n, n);
    g.strokeStyle = 'rgb(12 20 16 / .8)'; g.lineJoin = 'round'; g.lineWidth = 1.5 * k; g.fillStyle = '#66e6ff';
    for (const p of this.hf.layout.portals) { g.beginPath(); g.arc(this.at(p[1], n), this.at(p[3], n), 5 * k, 0, 7); g.fill(); g.stroke(); }
    g.font = `600 ${16 * k}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineWidth = 4 * k; g.fillStyle = '#eef7f2';
    const taken: number[][] = [];
    for (const o of new Map(this.zones.map((v) => [v.n, v])).values()) {
      const px = Math.min(n - 90 * k, Math.max(90 * k, this.at(o.x, n))), here = this.goal && Math.hypot(o.x - this.goal.x, o.z - this.goal.z) < 90, py = this.at(o.z, n) + (here ? 22 : -14) * k;
      const w = g.measureText(o.n).width / 2, box = [px - w, px + w, py - 15 * k, py + 4 * k];
      if (taken.some(([a, b, c, d]) => box[0] < b && box[1] > a && box[2] < d && box[3] > c)) continue;
      g.fillStyle = this.unlocked.has(o.n) ? '#eef7f2' : '#a9bdb4';
      taken.push(box); g.strokeText(o.n, px, py); g.fillText(o.n, px, py);
    }
    for (const { p, mate } of this.mates) {
      const px = this.at(p.x, n), py = this.at(p.z, n);
      g.beginPath(); g.arc(px, py, 7 * k, 0, 7); g.fillStyle = MATE; g.stroke(); g.fill(); g.strokeText(mate.name, px, py - 13 * k); g.fillText(mate.name, px, py - 13 * k);
    }
    if (this.goal) {
      const gx = this.at(this.goal.x, n), gz = this.at(this.goal.z, n);
      g.setLineDash([7 * k, 7 * k]); g.strokeStyle = '#ffce5c'; g.lineWidth = 2.5 * k; g.beginPath(); g.moveTo(this.at(x, n), this.at(z, n)); g.lineTo(gx, gz); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffce5c'; g.strokeStyle = '#14201a'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(gx, gz); g.arc(gx, gz - 17 * k, 9 * k, Math.PI * 0.8, Math.PI * 2.2); g.closePath(); g.fill(); g.stroke();
    }
    g.font = `700 ${24 * k}px ${FONT}`; g.lineWidth = 5 * k; g.strokeStyle = 'rgb(12 20 16 / .85)'; g.textBaseline = 'middle';
    ([['N', n / 2, 20 * k], ['S', n / 2, n - 20 * k], ['W', 20 * k, n / 2], ['E', n - 20 * k, n / 2]] as const).forEach(([c, px, py], i) => { g.fillStyle = i ? '#eef7f2' : '#ff7d66'; g.strokeText(c, px, py); g.fillText(c, px, py); });
    this.arrow(g, this.at(x, n), this.at(z, n), -heading, 1.5 * k);
  }

  openPortal(from: number, go: (i: number) => void, close: () => void) {
    this.menuOpen = true;
    const ul = this.menu.querySelector('ul')!, end = (f: () => void) => { this.menuOpen = false; this.menu.classList.remove('open'); f(); };
    ul.replaceChildren(...this.hf.layout.portals.flatMap((p, i) => {
      if (i === from) return [];
      const li = document.createElement('li'), b = document.createElement('button');
      b.className = 'btn w-full justify-start px-4 text-left'; b.textContent = p[0]; b.onclick = () => end(() => go(i));
      li.append(b);
      return [li];
    }));
    this.menu.querySelector<HTMLButtonElement>('.stay')!.onclick = () => end(close);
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
