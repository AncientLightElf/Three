import type { Account } from '../core/account';
import type { Kit } from '../heroes/kit';
import { G, glyph } from './icons';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** The screen between loading and playing: pick a hero, log in, start. */
export class Lobby {
  onPick?: (hero: number) => void;
  onStart?: () => void;
  constructor(private kits: Kit[], private account: Account) {
    $('#heroes').replaceChildren(...kits.map((k, i) => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.className = 'group flex w-60 items-center gap-4 bg-linear-to-r from-black/45 to-transparent text-left small:w-48 small:gap-3'; b.dataset.hero = k.id;
      b.innerHTML = `<span class="grid size-15 shrink-0 place-items-center rounded-full bg-black/45 ring-3 ring-white/90 ring-inset group-aria-pressed:text-[#ffe25a] group-aria-pressed:ring-[#ffe25a] small:size-12">${glyph(G[k.gender], 'size-8 small:size-7')}</span><span class="leading-tight"><b class="block text-xl font-normal small:text-base">${k.name}</b><span class="lv text-lg small:text-sm"></span></span>`;
      b.onclick = () => this.onPick?.(i); li.append(b); return li;
    }));
    $('#enter').onclick = () => this.onStart?.();
  }

  get open() { return document.body.classList.contains('lobby'); }
  show(open: boolean) { document.body.classList.toggle('lobby', open); document.body.classList.toggle('playing', !open); }

  draw(hero: number, lv: number) {
    const { account, kits } = this;
    document.querySelectorAll<HTMLElement>('#heroes button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === hero)); b.querySelector('.lv')!.textContent = `Lv.${lv}`; b.setAttribute('aria-label', kits[i].name); });
    $('#account-name').textContent = `Account: ${account.name ?? 'Guest'}`;
    const online = account.available && navigator.onLine;
    $('#server').innerHTML = `<i class="size-3 rounded-full ${online ? 'bg-[#2ee66b]' : 'bg-white/50'}"></i>${online ? 'Online' : 'Offline mode'}`;
  }
}
