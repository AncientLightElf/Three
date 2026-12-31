import type { Profile } from '../core/account';
import { ITEMS, SLOTS, type Inventory, type Item } from '../game/inventory';

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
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
    b.id = 'bag-open'; b.innerHTML = svg(PACK); b.setAttribute('aria-label', 'Inventory'); b.title = 'Inventory (B)'; b.onclick = () => this.toggle();
    p.id = 'bag'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Inventory');
    p.innerHTML = `<section><header><h2>Inventory</h2><button class="close" aria-label="Close">${svg('M6 6l12 12M18 6L6 18')}</button></header><p class="stats"></p><div class="grid"></div><p class="equip"></p><footer><div><b></b><p></p></div><button class="use">Use</button></footer></section>`;
    p.addEventListener('click', (e) => { if (e.target === p) this.toggle(false); });
    p.querySelector<HTMLElement>('.close')!.onclick = () => this.toggle(false);
    p.querySelector<HTMLElement>('.use')!.onclick = () => { if (this.items.take(this.picked)) { const i = this.picked; this.toggle(false); this.onUse?.(i); } };
    addEventListener('keydown', (e) => { if (this.open && (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.body.append(b, p);
    items.onChange = () => this.draw();
    this.draw();
  }

  /** stats and equipment of the account; empty for a guest */
  show(p?: Profile) {
    const s = p?.stats;
    this.panel.querySelector('.stats')!.textContent = p && s ? [p.name, s.title, `LV ${s.lv}`, `EXP ${s.exp}`, `HP ${s.hp}`, `MP ${s.mp}`, `Hungry ${s.hungry}`, `Thirsty ${s.thirsty}`, `Gold ${s.gold}`, `Point ${s.point}`].filter(Boolean).join(' · ') : '';
    this.panel.querySelector('.equip')!.textContent = p?.equip.length ? `Equipment: ${p.equip.join(', ')}` : '';
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open; this.panel.classList.toggle('open', open); this.draw(); this.onToggle?.(open);
    if (open) this.panel.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true });
  }

  private draw() {
    const grid = this.panel.querySelector('.grid')!, it = ITEMS[this.picked], n = this.items.of(this.picked);
    grid.replaceChildren(...Array.from({ length: 10 }, (_, k) => {
      const s = document.createElement('button'), i = SLOTS[k];
      if (!i) { s.disabled = true; return s; }
      const c = this.items.of(i);
      s.innerHTML = `${svg(ITEMS[i].icon)}<i>${c}</i>`; s.style.color = ITEMS[i].color; s.setAttribute('aria-label', `${ITEMS[i].name}, ${c}`);
      s.classList.toggle('on', i === this.picked); s.classList.toggle('none', c === 0);
      s.onclick = () => { this.picked = i; this.draw(); };
      return s;
    }));
    this.panel.querySelector('b')!.textContent = it.name; this.panel.querySelector('footer p')!.textContent = it.about;
    this.panel.querySelector<HTMLButtonElement>('.use')!.disabled = n < 1;
  }
}
