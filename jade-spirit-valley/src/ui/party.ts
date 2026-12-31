import * as THREE from 'three';
import type { Account } from '../core/account';
import type { Guests } from '../heroes/guest';
import { NEAR, type Mate, type Mode, type Party } from '../net/party';
import { CLOSE } from './hud';

const icon = (d: string, size: string) => `<svg class="icon ${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PEOPLE = 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.500a3.5 3.5 0 0 1 0 6.200M18 14.500a6.5 6.5 0 0 1 3.5 5.5';
const MIC = 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.500V21', OFF = `${MIC}M4 4l16 16`;
const VOICE: [Mode, string][] = [['off', 'Off'], ['near', `Nearby, ${NEAR} m`], ['party', 'Whole party']];

/** The party button, the microphone button, the panel behind them and the names above the other players. */
export class PartyPanel {
  open = false;
  onToggle?: (open: boolean) => void;
  private button = document.createElement('button');
  private voice = document.createElement('button');
  private panel = document.createElement('div');
  private names = document.createElement('div');
  private tags = new Map<string, HTMLElement>();
  private last: Mode = 'near';
  private busy = false;

  constructor(private party: Party, private account: Account, private where: () => THREE.Vector3) {
    const { button: b, voice: v, panel: p, names: n } = this, spot = 'chip fixed right-[calc(var(--r)+186px)] size-11 place-items-center rounded-2xl small:right-[calc(var(--r)+128px)] idle:invisible';
    b.id = 'party-open'; b.className = `${spot} top-[calc(var(--t)+52px)] grid`; b.title = 'Party (P)'; b.setAttribute('aria-label', 'Party'); b.onclick = () => this.toggle();
    b.innerHTML = `${icon(PEOPLE, 'size-6')}<i class="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-celadon text-xs font-bold text-jade not-italic empty:hidden"></i>`;
    v.id = 'voice'; v.className = `${spot} top-[calc(var(--t)+104px)] grid [&.on]:bg-celadon [&.on]:text-jade`; v.title = 'Microphone (V)'; v.onclick = () => void this.toggleVoice();
    n.id = 'names'; n.className = 'pointer-events-none fixed inset-0 overflow-hidden idle:invisible';
    p.id = 'party'; p.className = 'veil hidden place-items-center [&.open]:grid'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Party');
    p.innerHTML = `<section class="sheet flex max-h-[96dvh] w-[min(30rem,94vw)] flex-col gap-4 overflow-auto p-5 short:w-[min(44rem,94vw)] short:gap-3 short:px-5 short:py-3">
      <header class="flex items-center justify-between gap-4"><h2 class="text-2xl font-bold tracking-tight">Party</h2>${CLOSE}</header>
      <div class="guest grid gap-3"><p>Log in to play together. A party needs an account, so that everybody can see who is who.</p><div class="flex gap-3"><button class="enter btn-main grow">Log in</button><button class="new btn grow">Register</button></div></div>
      <div class="alone grid gap-3"><p class="text-mist/80">Start a party and send its code to up to three friends, or enter the code you got.</p>
        <button class="create btn-main">Start a party</button>
        <form class="flex gap-3"><input class="field text-lg font-semibold tracking-widest uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case" name="code" aria-label="Party code" placeholder="Party code" required minlength="6" maxlength="6" pattern="[A-Za-z2-9]{6}" title="6 letters and digits" autocomplete="off" autocapitalize="characters" spellcheck="false" /><button class="join btn shrink-0">Join</button></form></div>
      <div class="together grid gap-4 short:grid-cols-2 short:gap-x-8">
        <div class="grid content-start gap-4 short:gap-2"><div class="flex items-center justify-between gap-4"><div><span class="text-sm text-mist/80">Party code</span><b class="code block text-3xl leading-tight font-bold tracking-widest select-text"></b></div><button class="copy btn">Copy code</button></div>
        <ul class="grid gap-2 short:gap-1"></ul></div>
        <div class="grid content-start gap-4"><fieldset><legend class="mb-1.5 text-sm text-mist/80">Who hears your microphone</legend><div class="chip flex rounded-xl p-1">${VOICE.map(([m, label]) => `<label class="contents"><input type="radio" name="voice" value="${m}" class="peer sr-only" /><span class="grid min-h-10 grow place-items-center rounded-lg px-2 text-center text-sm font-medium text-mist/80 peer-checked:bg-celadon peer-checked:text-jade peer-focus-visible:outline-2 peer-focus-visible:outline-celadon">${label}</span></label>`).join('')}</div></fieldset>
        <button class="leave btn">Leave party</button></div></div>
      <p role="alert" class="rounded-xl bg-cinnabar/25 px-3 py-2 text-sm empty:hidden"></p>
      <p class="hint text-sm text-mist/70">Party members connect to each other directly and can see each other’s IP address. Share the code only with people you know.</p></section>`;
    const $ = <T extends HTMLElement>(s: string) => p.querySelector<T>(s)!, main = (s: string) => () => document.querySelector<HTMLElement>(s)!.click();
    p.onclick = (e) => { if (e.target === p) this.toggle(false); };
    $('.close').onclick = () => this.toggle(false); $('.enter').onclick = main('#login'); $('.new').onclick = main('#register');
    $('.create').onclick = () => void this.join(); $('form').onsubmit = (e) => { e.preventDefault(); void this.join($<HTMLInputElement>('[name=code]').value.toUpperCase()); };
    $('.leave').onclick = () => { party.leave(); this.draw(); };
    $('.copy').onclick = () => void navigator.clipboard.writeText(party.code).then(() => { $('.copy').textContent = 'Copied'; setTimeout(() => ($('.copy').textContent = 'Copy code'), 1600); }, () => this.problem('Copying is not allowed here. Read the code out or type it.'));
    p.querySelectorAll<HTMLInputElement>('[name=voice]').forEach((r) => { r.onchange = () => void this.speak(r.value as Mode); });
    addEventListener('keydown', (e) => { if (this.open && e.code === 'Escape' && !document.querySelector('dialog[open]')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.body.append(b, v, p); document.querySelector('#view')!.after(n); // names stay below the rest of the interface
    party.onChange = () => this.draw();
    this.draw();
  }

  toggle(open = !this.open) {
    if (open === this.open || (open && !this.account.available)) return;
    this.open = open; this.panel.classList.toggle('open', open); this.problem(''); this.draw(); this.onToggle?.(open);
  }

  /** the microphone button: off, or back to who heard you last */
  async toggleVoice() { if (this.party.code) await this.speak(this.party.mode === 'off' ? this.last : 'off'); }

  private async speak(mode: Mode) {
    const problem = await this.party.speak(mode);
    if (mode !== 'off') this.last = mode;
    if (problem && !this.open) this.toggle(true);
    this.problem(problem ?? ''); this.draw();
  }

  private async join(code?: string) {
    if (this.busy) return;
    this.busy = true; this.problem(''); this.draw();
    const problem = await this.party.join(code);
    this.busy = false; this.problem(problem ?? ''); this.draw();
  }

  private problem(text: string) { this.panel.querySelector('[role=alert]')!.textContent = text; }

  draw() {
    const { party, account, panel } = this, inside = account.name !== undefined, on = party.code !== '', $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
    this.button.hidden = !account.available; this.button.querySelector('i')!.textContent = on ? String(party.mates.length + 1) : '';
    this.voice.hidden = !on; this.voice.classList.toggle('on', party.mode !== 'off'); this.voice.innerHTML = icon(party.mode === 'off' ? OFF : MIC, 'size-6'); this.voice.setAttribute('aria-label', party.mode === 'off' ? 'Turn microphone on' : 'Turn microphone off');
    $('.guest').hidden = inside; $('.alone').hidden = !inside || on; $('.together').hidden = !on; $('.hint').hidden = !inside;
    $<HTMLButtonElement>('.create').disabled = $<HTMLButtonElement>('.join').disabled = this.busy;
    if (!on || !this.open) return;
    $('.code').textContent = party.code;
    panel.querySelectorAll<HTMLInputElement>('[name=voice]').forEach((r) => { r.checked = r.value === party.mode; });
    $('ul').replaceChildren(row(`${account.name} (you)`, ''), ...party.mates.map((m) => {
      const b = document.createElement('button');
      b.className = 'btn min-h-9 px-3 text-sm'; b.textContent = m.muted ? 'Unmute' : 'Mute'; b.setAttribute('aria-label', `${b.textContent} ${m.name}`); b.onclick = () => { m.muted = !m.muted; this.draw(); };
      return row(m.name, this.state(m), m.connected ? b : undefined);
    }));
  }

  private state(m: Mate) {
    if (!m.connected) return performance.now() - m.started > 60000 ? 'Could not connect, still trying' : 'Connecting…';
    return m.pose ? `${Math.round(this.where().distanceTo(_v.set(m.pose.x, m.pose.y, m.pose.z)))} m away` : 'Connected';
  }

  /** names above heads; call after the camera has moved */
  label(guests: Guests, camera: THREE.PerspectiveCamera) {
    if (this.open) this.party.mates.forEach((m, i) => { const s = this.panel.querySelectorAll('li > span')[i + 1], text = this.state(m); if (s && s.textContent !== text) s.textContent = text; });
    for (const [tab, e] of this.tags) if (!guests.all.has(tab)) { e.remove(); this.tags.delete(tab); }
    for (const [tab, g] of guests.all) {
      let e = this.tags.get(tab);
      if (!e) { e = document.createElement('span'); e.className = 'chip absolute top-0 left-0 rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap [&.on]:bg-celadon [&.on]:text-jade'; e.textContent = g.mate.name; this.names.append(e); this.tags.set(tab, e); }
      _v.copy(g.p).setY(g.p.y + 2.1); const far = _v.distanceTo(camera.position); _v.project(camera);
      e.hidden = !g.body || far > 120 || _v.z > 1; e.classList.toggle('on', g.mate.speaking);
      if (!e.hidden) e.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px, ${((1 - _v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    }
  }
}

function row(name: string, state: string, action?: HTMLElement) {
  const li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span');
  li.className = 'flex min-h-9 items-center gap-3'; a.className = 'font-semibold'; a.textContent = name; s.className = 'grow text-sm text-mist/80'; s.textContent = state;
  li.append(a, s); if (action) li.append(action);
  return li;
}
const _v = new THREE.Vector3();
