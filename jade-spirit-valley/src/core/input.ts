import { isTouch } from './quality';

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
    c.addEventListener('mousedown', () => { drag = true; if (this.enabled) this.lock(); });
    addEventListener('mouseup', () => (drag = false));
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === c || drag) this.addLook(e.movementX, e.movementY, 0.0022);
    });
  }

  /** Left half: floating joystick (push past the rim = sprint). Right half: look, two fingers = zoom. */
  private bindTouch() {
    document.body.classList.add('touch');
    const ui = document.createElement('div');
    ui.id = 'touch';
    ui.innerHTML = `<div id="stick" hidden><i></i></div>
      <button id="t-swap" aria-label="Ganti karakter"><svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg></button>
      <button id="t-jump" aria-label="Lompat"><svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6"/></svg></button>`;
    document.body.append(ui);
    const stick = ui.querySelector<HTMLElement>('#stick')!;
    const knob = stick.querySelector('i')!;
    const press = (id: string, f: () => void) =>
      ui.querySelector(id)!.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.enabled) f(); });
    press('#t-jump', () => (this.jump = true));
    press('#t-swap', () => (this.swapRequested = true));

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
