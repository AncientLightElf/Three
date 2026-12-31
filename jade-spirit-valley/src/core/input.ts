import { G, glyph } from '../ui/icons';
import type { View } from '../ui/menu';
import { isTouch } from './quality';

/** what a hero can be asked to do; a number is an entry of its emote menu */
export type Act = 'hit' | 'art' | 'art1' | 'art2' | 'art3' | 'chat' | number;
const ARTS = ['art', 'art1', 'art2', 'art3'] as const, LETTERS = ['F', 'H', 'Y', 'U'];
const MENUS: Record<string, View> = { KeyQ: 'quest', KeyO: 'shop', KeyK: 'info' };
const ACTS: Record<string, Act> = { KeyJ: 'hit', KeyF: 'art', KeyH: 'art1', KeyY: 'art2', KeyU: 'art3', KeyE: 'chat', Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5 };

const from = (x: number, y: number) => `right:calc(var(--r) + ${x}px);bottom:calc(var(--b) + var(--lift) + ${y}px)`;

/** Device-agnostic input state. Desktop and touch write into the same fields. */
export class Input {
  /** x = strafe, y = forward, length ≤ 1 */
  readonly move = { x: 0, y: 0 };
  sprint = false;
  zoom = 0;
  enabled = false;
  onMap?: () => void;
  onFast?: () => void;
  onMute?: () => void;
  onBag?: () => void;
  onParty?: () => void;
  onVoice?: () => void;
  onMount?: () => void;
  onFly?: () => void;
  onCraft?: () => void;
  onPet?: () => void;
  onMenu?: (what: View) => void;
  onAct?: (what: Act) => void;
  private look = { x: 0, y: 0 };
  private jump = false;
  private keys = new Set<string>();
  private running = false;
  private hitting = false;
  private touchMove = { x: 0, y: 0, sprint: false };

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'Space') this.jump = true;
        if (e.code === 'KeyM') this.onMap?.();
        if (e.code === 'KeyN') this.onMute?.();
        if (e.code === 'KeyT') this.onFast?.();
        if (e.code === 'KeyB' || e.code === 'KeyI') this.onBag?.();
        if (e.code === 'KeyP') this.onParty?.();
        if (e.code === 'KeyV') this.onVoice?.();
        if (e.code === 'KeyR') this.onMount?.();
        if (e.code === 'KeyX') this.onFly?.();
        if (e.code === 'KeyZ') this.onCraft?.();
        if (e.code === 'KeyG') this.onPet?.();
        if (e.code in MENUS) this.onMenu?.(MENUS[e.code]);
        if (e.code in ACTS) this.onAct?.(ACTS[e.code]);
      }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.hitting = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });
    this.bindSide(); this.bindMoves();
    if (isTouch) this.bindTouch();
    else this.bindMouse();
  }

  /** the attack is held down */
  get held() { return this.enabled && (this.hitting || this.keys.has('KeyJ')); }

  /** a button for every art beyond the one each hero has */
  skills(list: { label: string; icon?: string }[]) {
    const box = document.querySelector<HTMLElement>('#skills')!, at = [[], [94, 2], [150, 54], [182, 102]];
    const first = document.querySelector('#t-art'); if (first) { first.innerHTML = glyph(list[0].icon ?? G.art, 'size-8'); first.ariaLabel = list[0].label; }
    box.replaceChildren(...(list.length > 1 ? list.slice(isTouch ? 1 : 0) : []).map(({ label, icon }, k) => {
      const i = isTouch ? k + 1 : k, b = document.createElement('button'); b.className = isTouch ? 'pad fixed size-11 idle:invisible' : 'pad relative! size-13'; b.ariaLabel = label; b.title = `${label} (${LETTERS[i]})`; b.dataset.art = String(i);
      b.innerHTML = `${glyph(icon ?? G.art, 'size-7')}${isTouch ? '' : `<kbd class="absolute -top-1.5 -right-1 grid size-5 place-items-center rounded-sm bg-black/80 font-sans text-xs">${LETTERS[i]}</kbd>`}`; if (isTouch) b.style.cssText = from(at[i][0], at[i][1]);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.enabled) this.onAct?.(ARTS[i]); }); return b;
    }));
  }

  /** entries of the emote menu for the current hero */
  menu(list: [label: string, act: Act][]) {
    const box = document.querySelector<HTMLElement>('#moods');
    box?.replaceChildren(...list.filter(([, act]) => act !== 'chat').map(([label, act]) => { const b = document.createElement('button'); b.className = 'min-h-10 rounded-md bg-[#1d4a52] ring-1 ring-[#7fd0dc]/60 ring-inset px-4 text-sm active:bg-pine'; b.textContent = label; b.addEventListener('click', () => { this.closeMenu?.(); if (this.enabled) this.onAct?.(act); }); return b; }));
    document.querySelector<HTMLElement>('#talk')!.hidden = !list.some(([, act]) => act === 'chat');
  }
  /** talk and emotes in the lower left corner */
  private bindSide() {
    const ui = document.createElement('div'), orb = 'orb grid size-13 place-items-center rounded-full small:size-10';
    ui.id = 'side'; ui.className = 'fixed bottom-[calc(var(--b)+var(--lift))] left-(--l) z-[1] flex flex-col-reverse gap-3 small:gap-2 idle:invisible';
    ui.innerHTML = `<button id="t-mood" class="${orb}" aria-label="Emotes" title="Emotes" aria-expanded="false">${glyph(G.faces)}</button><button id="talk" class="${orb}" aria-label="Talk" title="Talk (E)">${glyph(G.chat)}</button>
      <div id="moods" class="absolute bottom-0 left-[calc(100%+12px)] z-10 short:bottom-12 grid w-max grid-cols-2 gap-1.5" hidden></div>`;
    document.body.append(ui);
    const moods = ui.querySelector<HTMLElement>('#moods')!, toggle = ui.querySelector<HTMLElement>('#t-mood')!, open = (v: boolean) => { moods.hidden = !v; toggle.setAttribute('aria-expanded', String(v)); };
    toggle.onclick = () => open(!!moods.hidden); this.closeMenu = () => open(false);
    ui.querySelector<HTMLElement>('#talk')!.onclick = () => { if (this.enabled) this.onAct?.('chat'); };
  }
  /** run, mount and pet: beside the attack on a phone, in the lower right corner elsewhere */
  private bindMoves() {
    const ui = document.createElement('div'); ui.id = 'moves'; ui.className = `idle:invisible ${isTouch ? 'contents' : 'fixed right-(--r) bottom-[calc(var(--b)+var(--lift)+14px)] flex gap-3'}`;
    ui.innerHTML = ([['t-run', 'Run (Shift)', G.run, 128, 116], ['t-mount', 'Mount (R)', G.horse, 76, 120], ['t-fly', 'Fly (X)', G.wing, 72, 172], ['t-pet', 'Pet (G)', G.paw, 16, 154]] as const).map(([id, label, icon, x, y]) => `<button id="${id}" class="orb ${isTouch ? 'fixed size-11' : 'size-13'} grid place-items-center rounded-full aria-pressed:bg-celadon aria-pressed:text-jade idle:invisible" ${isTouch ? `style="${from(x, y)}"` : ''} aria-label="${label.replace(/ \(.*/, '')}" title="${label}" aria-pressed="false">${glyph(icon)}</button>`).join('');
    const arts = document.createElement('div'); arts.id = 'skills'; arts.className = `idle:invisible ${isTouch ? 'contents' : 'fixed right-(--r) bottom-[calc(var(--b)+var(--lift)+82px)] flex gap-3'}`;
    document.body.append(ui, arts);
    const on = (id: string, f: () => void) => { ui.querySelector<HTMLElement>(id)!.onclick = () => { if (this.enabled) f(); }; };
    on('#t-run', () => { this.running = !this.running; this.press('t-run', this.running); }); on('#t-mount', () => this.onMount?.()); on('#t-fly', () => this.onFly?.()); on('#t-pet', () => this.onPet?.());
  }
  /** shows a switch as on or off */
  press(id: 't-run' | 't-mount' | 't-fly' | 't-pet', on: boolean) { document.querySelector(`#${id}`)!.setAttribute('aria-pressed', String(on)); }
  private closeMenu?: () => void;

  lock() {
    // a menu may have opened before the browser grants the lock
    if (!isTouch) void Promise.resolve(this.canvas.requestPointerLock()).then(() => { if (!this.enabled) document.exitPointerLock(); }).catch(() => undefined);
  }

  update() {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.touchMove.x;
    let y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.touchMove.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.move.x = this.enabled ? x : 0;
    this.move.y = this.enabled ? y : 0;
    this.sprint = k('ShiftLeft', 'ShiftRight') === 1 || this.touchMove.sprint || this.running;
  }

  takeLook() { const { x, y } = this.look; this.look.x = this.look.y = 0; return { x, y }; }
  takeJump() { const j = this.jump; this.jump = false; return j; }
  takeZoom() { const z = this.zoom; this.zoom = 0; return z; }

  private addLook(dx: number, dy: number, gain: number) {
    if (!this.enabled) return;
    this.look.x += dx * gain;
    this.look.y += dy * gain;
  }

  private bindMouse() {
    const c = this.canvas;
    let drag = false;
    c.addEventListener('mousedown', (e) => { drag = true; if (!this.enabled) return; if (document.pointerLockElement !== c) this.lock(); else if (e.button < 3) { this.hitting = e.button === 0; this.onAct?.(e.button === 2 ? 'art' : 'hit'); } });
    addEventListener('mouseup', () => (drag = this.hitting = false));
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === c || drag) this.addLook(e.movementX, e.movementY, 0.0022);
    });
  }

  /** Left half: floating joystick (push past the rim = sprint). Right half: look, two fingers = zoom. */
  private bindTouch() {
    document.body.classList.add('touch');
    const ui = document.createElement('div');
    ui.id = 'touch'; ui.className = 'pointer-events-none fixed inset-0 idle:invisible';
    const hit = 'absolute right-(--r) bottom-[calc(var(--b)+var(--lift))]';
    ui.innerHTML = `<div id="stick" class="absolute -m-14 size-28 rounded-full bg-[#23303a]/45 opacity-60 ring-2 ring-white/15 ring-inset [&.held]:opacity-100 [&.sprint]:ring-celadon"><i class="absolute inset-8 rounded-full bg-[#eef6ee]/90"></i></div>
      <button id="t-hit" class="pad ${hit} size-[84px]" aria-label="Attack"><svg class="size-14" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 5l25 19-6 7L9 11z" fill="#f5f7f4"/><path d="M7 5l19 26 3-3.500z" fill="#c9d3d0"/><path d="M36 21l3 3-13 14-3-3z" fill="#e9dfc6"/><path d="M34 31l9 8-4 4-8-9z" fill="#d9705a"/></svg></button>
      <button id="t-jump" class="pad size-[52px]" style="${from(16, 94)}" aria-label="Jump">${glyph(G.jump, 'size-7')}</button>
      <button id="t-art" class="pad size-[56px]" style="${from(88, 56)}" aria-label="Spirit art">${glyph(G.art, 'size-8')}</button>`;
    document.body.append(ui);
    const stick = ui.querySelector<HTMLElement>('#stick')!;
    const knob = stick.querySelector('i')!;
    const press = (id: string, f: () => void) =>
      ui.querySelector(id)!.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.enabled) f(); });
    press('#t-jump', () => (this.jump = true));
    press('#t-hit', () => { this.hitting = true; this.onAct?.('hit'); });
    for (const e of ['pointerup', 'pointercancel']) addEventListener(e, (p) => { if ((p.target as Element | null)?.closest?.('#t-hit')) this.hitting = false; });
    press('#t-art', () => this.onAct?.('art'));
    const rest = () => { stick.style.translate = `calc(var(--l) + 130px) calc(100dvh - var(--b) - var(--lift) - 108px)`; knob.style.translate = '0 0'; stick.classList.remove('held', 'sprint'); };
    rest();

    const R = 56;
    let stickId = -1;
    let ox = 0, oy = 0;
    const looks = new Map<number, { x: number; y: number }>();
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      c.setPointerCapture(e.pointerId);
      if (e.clientX < innerWidth * 0.45 && stickId < 0) {
        stickId = e.pointerId; ox = e.clientX; oy = e.clientY;
        stick.style.translate = `${ox}px ${oy}px`; stick.classList.add('held'); knob.style.translate = '0 0';
      } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerId === stickId) {
        const dx = e.clientX - ox, dy = e.clientY - oy, l = Math.hypot(dx, dy) || 1, m = Math.min(l, R);
        knob.style.translate = `${(dx / l) * m}px ${(dy / l) * m}px`;
        const s = m / R < 0.14 ? 0 : m / R;
        this.touchMove.x = (dx / l) * s; this.touchMove.y = (-dy / l) * s; this.touchMove.sprint = l > R * 1.35;
        stick.classList.toggle('sprint', this.touchMove.sprint);
        return;
      }
      const p = looks.get(e.pointerId);
      if (!p) return;
      if (looks.size === 2) {
        const o = [...looks].find(([id]) => id !== e.pointerId)![1];
        this.zoom -= (Math.hypot(e.clientX - o.x, e.clientY - o.y) - Math.hypot(p.x - o.x, p.y - o.y)) * 0.03;
      } else this.addLook(e.clientX - p.x, e.clientY - p.y, 0.0055);
      p.x = e.clientX; p.y = e.clientY;
    });
    const end = (e: PointerEvent) => {
      looks.delete(e.pointerId);
      if (e.pointerId !== stickId) return;
      stickId = -1; rest(); this.touchMove = { x: 0, y: 0, sprint: false };
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }
}
