/** what is kept for a player between visits */
export interface State { x: number; y: number; z: number; yaw: number; hero: string; items: Record<string, number>; /** place → unlocked */ maps: Record<string, boolean> }
export interface Stats { title: string; lv: number; exp: number; hp: number; mp: number; hungry: number; thirsty: number; gold: number; point: number }
export interface Profile { stats: Stats; name: string; at: { x: number; y: number; z: number; yaw: number } | null; hero: string; items: Record<string, number> | null; unlocked: string[]; equip: string[] }
interface Kept { token: string; name: string; /** progress the server has not confirmed yet */ unsent?: State }
type Reply = { error?: string; token?: string; player?: Profile };

const KEY = 'account', PENDING = 'login', SITE = 'https://ancientlightelf.github.io/Three/', EVERY = 60;
/** the Android app, which signs in through the browser */
export const isApp = navigator.userAgent.includes('ImmortalRealmApp');

const base64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

/** Google account of the player. The game works the same without one, and without a connection. */
export class Account {
  profile?: Profile;
  onChange?: () => void;
  private kept?: Kept;
  private api = '';
  private due = EVERY;
  private sent = '';

  get available() { return this.api !== ''; }
  /** undefined when signed out */
  get name() { return this.kept && (this.kept.name || 'cultivator'); }
  /** progress of the last visit when the server could not be reached */
  get unsent() { return this.kept?.unsent; }

  /** resolves when the account has been read, or could not be */
  async open() {
    try { this.kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined; } catch { /* damaged or no storage: signed out */ }
    addEventListener('login-code', (e) => void this.redeem((e as CustomEvent<string>).detail));
    const code = /^#code=(\w{64})$/.exec(location.hash)?.[1];
    if (code) history.replaceState(null, '', location.pathname + location.search);
    try {
      const { clientId, api } = await (await fetch('account.json')).json() as { clientId: string; api: string };
      if (!clientId || !api) return;
      this.api = api;
      if (code) await this.redeem(code);
      else if (this.kept) await this.load();
    } catch (e) { console.warn('account', e); }
  }

  async signIn() {
    const verifier = base64(crypto.getRandomValues(new Uint8Array(32))), challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    localStorage.setItem(PENDING, verifier); sessionStorage.setItem('back', location.search);
    location.href = `${isApp ? `${SITE}login.html?app&` : 'login.html?'}challenge=${challenge}`;
  }

  signOut() { this.keep(undefined); this.profile = undefined; this.onChange?.(); }

  /** call every frame while playing */
  tick(dt: number, state: () => State) { if (this.kept && (this.due -= dt) < 0) { this.due = EVERY; void this.save(state()); } }

  async save(state: State) {
    const body = JSON.stringify(state);
    if (!this.kept || body === this.sent) return;
    this.keep({ ...this.kept, unsent: state });
    if (!this.available) return;
    try {
      const r = await this.ask({ do: 'save', token: this.kept.token, state });
      if (r.error === 'signed_out') this.signOut();
      else if (!r.error) { this.sent = body; if (this.kept && JSON.stringify(this.kept.unsent) === body) this.keep({ ...this.kept, unsent: undefined }); }
    } catch { /* offline: sent with the next save or the next visit */ }
  }

  private async load() {
    const { token, unsent } = this.kept!, r = await this.ask({ do: 'load', token, state: unsent });
    if (r.error === 'signed_out') this.signOut();
    else if (r.player) { this.profile = r.player; this.keep({ token, name: r.player.name }); this.onChange?.(); }
  }

  private async redeem(code: string) {
    const verifier = localStorage.getItem(PENDING);
    if (!verifier || !this.available) return;
    localStorage.removeItem(PENDING);
    const r = await this.ask({ do: 'token', code, verifier }).catch((): Reply => ({}));
    if (r.token && r.player) { this.profile = r.player; this.keep({ token: r.token, name: r.player.name }); }
    this.onChange?.();
  }

  private keep(k?: Kept) {
    this.kept = k;
    try { if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); } catch { /* signed in until the page closes */ }
  }

  /** plain text body: a "simple" request, because Apps Script cannot answer a preflight */
  private async ask(q: object): Promise<Reply> { return (await fetch(this.api, { method: 'POST', body: JSON.stringify(q), keepalive: true, signal: AbortSignal.timeout(20000) })).json() as Promise<Reply>; }
}
