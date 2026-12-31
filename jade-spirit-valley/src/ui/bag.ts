import type { Profile } from '../core/account';
import { CLOSE } from './hud';
import { ITEMS, SLOTS, type Inventory, type Item } from '../game/inventory';

const svg = (d: string, size: string) => `<svg class="icon ${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PACK = 'M10 4.5V4a2 2 0 0 1 4 0v.5M6 10a5.5 5.5 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM6 10c2.5 2.6 9.5 2.6 12 0M12 11v3M8.5 21v-4h7v4M6 13H4.500a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1H6M18 13h1.500a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H18';

/** The backpack button and the panel behind it. */
export class Bag {
  readonly button = document.createElement('button');
  private panel = document.createElement('div');
  private picked: Item = 'blossom';
  open = false;
  onToggle?: (open: boolean) => void;
  onUse?: (i: Item) => void;

  constructor(private items: Inventory) {
    const { button: b, panel: p } = this;
    b.id = 'bag-open'; b.innerHTML = svg(PACK, 'size-6'); b.setAttribute('aria-label', 'Inventory'); b.title = 'Inventory (B)'; b.onclick = () => this.toggle();
    b.className = 'chip fixed top-(--t) right-[calc(var(--r)+186px)] grid size-11 place-items-center rounded-2xl small:right-[calc(var(--r)+128px)] idle:invisible';
    p.id = 'bag'; p.className = 'veil hidden place-items-center [&.open]:grid'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Inventory');
    p.innerHTML = `<section class="sheet flex max-h-[96dvh] w-[min(34rem,94vw)] flex-col gap-4 overflow-auto p-5 short:w-[min(42rem,94vw)] short:gap-2.5 short:px-5 short:py-3">
      <header class="flex items-center justify-between gap-4"><div class="flex flex-wrap items-baseline gap-x-3"><h2 class="text-2xl font-bold tracking-tight"></h2><span class="title text-celadon"></span></div>${CLOSE}</header>
      <dl class="stats grid grid-cols-4 gap-x-4 gap-y-2 empty:hidden short:grid-cols-8"></dl>
      <div class="slots grid grid-cols-5 gap-2 short:grid-cols-10 short:gap-1.5"></div>
      <p class="equip text-sm text-mist/80 empty:hidden"></p>
      <footer class="flex items-center justify-between gap-5"><div><b class="text-lg font-semibold short:text-base"></b><p class="text-sm text-mist/80"></p></div><button class="use btn-main shrink-0 px-7">Use</button></footer></section>`;
    p.addEventListener('click', (e) => { if (e.target === p) this.toggle(false); });
    p.querySelector<HTMLElement>('.close')!.onclick = () => this.toggle(false);
    p.querySelector<HTMLElement>('.use')!.onclick = () => { if (this.items.take(this.picked)) { const i = this.picked; this.toggle(false); this.onUse?.(i); } };
    addEventListener('keydown', (e) => { if (this.open && (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.body.append(b, p);
    items.onChange = () => this.draw();
    this.draw(); this.show();
  }

  /** stats and equipment of the account; empty for a guest */
  show(p?: Profile) {
    const s = p?.stats, $ = (q: string) => this.panel.querySelector(q)!;
    $('h2').textContent = p?.name || 'Inventory'; $('.title').textContent = s?.title ?? '';
    const rows: [string, number][] = s ? [['Level', s.lv], ['EXP', s.exp], ['HP', s.hp], ['MP', s.mp], ['Hungry', s.hungry], ['Thirsty', s.thirsty], ['Gold', s.gold], ['Points', s.point]] : [];
    $('.stats').replaceChildren(...rows.map(([name, v]) => {
      const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.className = 'text-xs text-mist/70'; dt.textContent = name; dd.className = 'text-lg leading-tight font-semibold tabular-nums'; dd.textContent = v.toLocaleString('en'); d.append(dt, dd);
      return d;
    }));
    $('.equip').textContent = p?.equip.length ? `Equipment: ${p.equip.join(', ')}` : '';
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open; this.panel.classList.toggle('open', open); this.draw(); this.onToggle?.(open);
    if (open) this.panel.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true });
  }

  private draw() {
    const grid = this.panel.querySelector('.slots')!, it = ITEMS[this.picked], n = this.items.of(this.picked);
    grid.replaceChildren(...Array.from({ length: 10 }, (_, k) => {
      const s = document.createElement('button'), i = SLOTS[k];
      s.className = 'relative grid aspect-square place-items-center rounded-2xl bg-pine short:rounded-xl disabled:bg-mist/5 [&.none]:opacity-40 [&.on]:ring-2 [&.on]:ring-celadon';
      if (!i) { s.disabled = true; return s; }
      const c = this.items.of(i);
      s.innerHTML = `${svg(ITEMS[i].icon, 'size-7/12')}<i class="absolute right-2 bottom-1 text-sm font-semibold text-mist not-italic tabular-nums short:right-1.5 short:bottom-0 short:text-xs">${c}</i>`; s.style.color = ITEMS[i].color; s.setAttribute('aria-label', `${ITEMS[i].name}, ${c}`);
      s.classList.toggle('on', i === this.picked); s.classList.toggle('none', c === 0);
      s.onclick = () => { this.picked = i; this.draw(); };
      return s;
    }));
    this.panel.querySelector('b')!.textContent = it.name; this.panel.querySelector('footer p')!.textContent = it.about;
    this.panel.querySelector<HTMLButtonElement>('.use')!.disabled = n < 1;
  }
}
