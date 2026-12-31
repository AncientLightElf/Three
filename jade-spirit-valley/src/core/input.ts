import { isTouch } from './quality';

/** what a hero can be asked to do; a number is an entry of its emote menu */
export type Act = 'hit' | 'art' | 'chat' | number;
const ACTS: Record<string, Act> = { KeyJ: 'hit', KeyF: 'art', KeyE: 'chat', Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5 };

/** Device-agnostic input state. Desktop and touch write into the same fields. */
export class Input {
  /** x = strafe, y = forward, length ≤ 1 */
  readonly move = { x: 0, y: 0 };
  sprint = false;
  zoom = 0;
  swapRequested = false;
  enabled = false;
  onMap?: () => void;
  onFast?: () => void;
  onMute?: () => void;
  onBag?: () => void;
  onParty?: () => void;
  onVoice?: () => void;
  onAct?: (what: Act) => void;
  private look = { x: 0, y: 0 };
  private jump = false;
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0, sprint: false };

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'Space') this.jump = true;
        if (e.code === 'KeyC') this.swapRequested = true;
        if (e.code === 'KeyM') this.onMap?.();
        if (e.code === 'KeyN') this.onMute?.();
        if (e.code === 'KeyT') this.onFast?.();
        if (e.code === 'KeyB' || e.code === 'KeyI') this.onBag?.();
        if (e.code === 'KeyP') this.onParty?.();
        if (e.code === 'KeyV') this.onVoice?.();
        if (e.code in ACTS) this.onAct?.(ACTS[e.code]);
      }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });
    if (isTouch) this.bindTouch();
    else this.bindMouse();
  }

  /** entries of the emote menu for the current hero */
  menu(list: [label: string, act: Act][]) {
    const box = document.querySelector<HTMLElement>('#moods');
    box?.replaceChildren(...list.map(([label, act]) => { const b = document.createElement('button'); b.className = 'chip min-h-11 rounded-2xl px-4 text-sm font-semibold active:bg-pine'; b.textContent = label; b.addEventListener('click', () => { this.closeMenu?.(); if (this.enabled) this.onAct?.(act); }); return b; }));
  }
  private closeMenu?: () => void;

  lock() {
    if (!isTouch) void Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined);
  }

  update() {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.touchMove.x;
    let y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.touchMove.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.move.x = this.enabled ? x : 0;
    this.move.y = this.enabled ? y : 0;
    this.sprint = k('ShiftLeft', 'ShiftRight') === 1 || this.touchMove.sprint;
  }

  takeLook() { const { x, y } = this.look; this.look.x = this.look.y = 0; return { x, y }; }
  takeJump() { const j = this.jump; this.jump = false; return j; }
  takeZoom() { const z = this.zoom; this.zoom = 0; return z; }
  takeSwap() { const s = this.swapRequested; this.swapRequested = false; return s; }

  private addLook(dx: number, dy: number, gain: number) {
    if (!this.enabled) return;
    this.look.x += dx * gain;
    this.look.y += dy * gain;
  }

  private bindMouse() {
    const c = this.canvas;
    let drag = false;
    c.addEventListener('mousedown', (e) => { drag = true; if (!this.enabled) return; if (document.pointerLockElement !== c) this.lock(); else if (e.button < 3) this.onAct?.(e.button === 2 ? 'art' : 'hit'); });
    addEventListener('mouseup', () => (drag = false));
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === c || drag) this.addLook(e.movementX, e.movementY, 0.0022);
    });
  }

  /** Left half: floating joystick (push past the rim = sprint). Right half: look, two fingers = zoom. */
  private bindTouch() {
    document.body.classList.add('touch');
    const ui = document.createElement('div');
    ui.id = 'touch'; ui.className = 'pointer-events-none fixed inset-0 idle:invisible';
    ui.innerHTML = `<div id="stick" class="absolute -m-14 size-28 rounded-full bg-jade/30 ring-2 ring-mist/50 ring-inset [&.sprint]:ring-celadon" hidden><i class="absolute inset-8 rounded-full bg-mist/80"></i></div>
      <button id="t-hit" class="pad right-(--r) bottom-(--b) size-[84px] bg-cinnabar/90 text-white ring-white/40" aria-label="Attack"><svg class="icon size-11" viewBox="0 0 24 24"><path d="M20 4l-1 5-9 9-3-3 9-9zM5 13l6 6M7.5 16.5L4 20"/></svg></button>
      <button id="t-jump" class="pad right-[calc(var(--r)+16px)] bottom-[calc(var(--b)+94px)] size-[52px]" aria-label="Jump"><svg class="icon size-7" viewBox="0 0 24 24"><path d="M6 12l6-6 6 6M6 18l6-6 6 6"/></svg></button>
      <button id="t-art" class="pad right-[calc(var(--r)+96px)] bottom-(--b) size-[58px]" aria-label="Spirit art"><svg class="icon size-8" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9M12 7.4v.2M12 16.4v.2"/></svg></button>
      <button id="t-mood" class="pad right-[calc(var(--r)+90px)] bottom-[calc(var(--b)+70px)]" aria-label="Emotes" aria-expanded="false"><svg class="icon size-6" viewBox="0 0 24 24"><path d="M12 21a9 9 0 1 1 9-9 9 9 0 0 1-9 9zM8 14c1 2 2.4 3 4 3s3-1 4-3M8.5 9.5v.5M15.5 9.5v.5"/></svg></button>
      <button id="t-swap" class="pad right-[calc(var(--r)+162px)] bottom-(--b)" aria-label="Switch hero"><svg class="icon size-6" viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg></button>
      <div id="moods" class="pointer-events-auto absolute right-(--r) bottom-[calc(var(--b)+156px)] grid grid-cols-2 gap-2 short:right-[calc(var(--r)+218px)] short:bottom-(--b)" hidden></div>`;
    document.body.append(ui);
    const stick = ui.querySelector<HTMLElement>('#stick')!;
    const knob = stick.querySelector('i')!;
    const press = (id: string, f: () => void) =>
      ui.querySelector(id)!.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.enabled) f(); });
    press('#t-jump', () => (this.jump = true));
    press('#t-swap', () => (this.swapRequested = true));
    press('#t-hit', () => this.onAct?.('hit'));
    press('#t-art', () => this.onAct?.('art'));
    const moods = ui.querySelector<HTMLElement>('#moods')!, toggle = ui.querySelector('#t-mood')!, open = (v: boolean) => { moods.hidden = !v; toggle.setAttribute('aria-expanded', String(v)); };
    press('#t-mood', () => open(!!moods.hidden)); this.closeMenu = () => open(false);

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
        stick.style.translate = `${ox}px ${oy}px`; stick.hidden = false; knob.style.translate = '0 0';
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
      stickId = -1; stick.hidden = true; this.touchMove = { x: 0, y: 0, sprint: false };
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }
}
