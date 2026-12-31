/**
 * Accounts of Xian Xia, kept in the spreadsheet this script is attached to.
 * The game never touches the sheet. It talks to this script, which checks the Google account behind every request.
 * Setup: README, "Login Google dan database".
 */
const SHEET = 'Db_';
const COLUMNS = ['user_id', 'email', 'name', 'created_at', 'last_login', 'last_save', 'x', 'y', 'z', 'yaw', 'hero', 'items', 'maps_unlocked', 'maps_locked', 'paid_equip'];
const COL = Object.fromEntries(COLUMNS.map((c, i) => [c, i]));
const TEXT = ['user_id', 'email', 'name', 'hero', 'items', 'maps_unlocked', 'maps_locked', 'paid_equip'];
const DAYS = 90;

/** Run once by hand: writes the header row and creates the key that signs sessions. */
function setup() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET), props = PropertiesService.getScriptProperties(), head = s.getRange(1, 1, 1, COLUMNS.length);
  if (head.getValues()[0].some(String) && !sameHeader(s)) throw new Error(`Row 1 of ${SHEET} holds something else. Empty it first.`);
  head.setValues([COLUMNS]).setFontWeight('bold');
  s.setFrozenRows(1);
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!props.getProperty('CLIENT_ID')) throw new Error('Header written. Now add CLIENT_ID under Project Settings > Script properties.');
}

function doPost(e) {
  let out;
  try {
    const text = e.postData.contents;
    if (text.length > 12000) throw new Refusal('bad_request');
    const q = JSON.parse(text), acts = { login, token, load, save }, act = Object.hasOwn(acts, q?.do) && acts[q.do];
    if (!act) throw new Refusal('bad_request');
    out = act(q);
  } catch (err) {
    if (!(err instanceof Refusal)) console.error(err);
    out = { error: err instanceof Refusal ? err.message : 'failed' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

class Refusal extends Error {}

/** login page: a Google ID token becomes a one-time code that only the game that started the login can use */
function login({ credential, challenge }) {
  if (!/^[\w-]{43}$/.test(challenge) || typeof credential !== 'string') throw new Refusal('bad_request');
  const r = UrlFetchApp.fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Refusal('signed_out');
  const c = JSON.parse(r.getContentText()), own = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad(credential.split('.')[1]))).getDataAsString()); // signature checked by Google above
  if (c.aud !== prop('CLIENT_ID') || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss) || Number(c.exp) * 1000 < Date.now() || own.nonce !== challenge) throw new Refusal('signed_out');
  const code = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put(code, JSON.stringify({ challenge, sub: String(c.sub), email: own.email, name: own.name }), 300);
  return { code };
}

/** game: the code and the secret it was asked for with become a session */
function token({ code, verifier }) {
  if (!/^\w{64}$/.test(code) || typeof verifier !== 'string') throw new Refusal('bad_request');
  const who = locked(() => { const cache = CacheService.getScriptCache(), v = cache.get(code); cache.remove(code); return v && JSON.parse(v); });
  if (!who || who.challenge !== web(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, verifier))) throw new Refusal('signed_out');
  const exp = Math.floor(Date.now() / 1000) + DAYS * 86400;
  return { token: `${who.sub}.${exp}.${sign(`${who.sub}.${exp}`)}`, player: enter(who.sub, who) };
}

/** `state`: progress made without a connection, stored before the account is read */
function load({ token, state }) {
  const id = session(token);
  if (state) save({ token, state });
  return { player: enter(id) };
}

function save({ token, state }) {
  const id = session(token), c = clean(state);
  locked(() => {
    const s = sheet(), row = find(s, id);
    if (!row) throw new Refusal('signed_out');
    const known = new Set(list(s.getRange(row, COL.maps_unlocked + 1).getValue())), names = Object.keys(c.maps); // a place once unlocked stays unlocked
    names.forEach((n) => c.maps[n] && known.add(n));
    // paid_equip lies outside this range: only the owner of the sheet fills it in
    const from = COL.last_save, to = COL.maps_locked;
    s.getRange(row, from + 1, 1, to - from + 1).setValues([[new Date(), c.x, c.y, c.z, c.yaw, c.hero, JSON.stringify(c.items), [...known].join(', '), names.filter((n) => !known.has(n)).join(', ')]]);
  });
  return { ok: true };
}

function enter(id, who) {
  return locked(() => {
    const s = sheet(), now = new Date();
    let row = find(s, id);
    if (!row) {
      if (!who) throw new Refusal('signed_out');
      row = s.getLastRow() + 1;
      if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 200);
      s.getRange(row, 1, 1, COLUMNS.length).setNumberFormats([COLUMNS.map((c) => (TEXT.includes(c) ? '@' : /^(created|last)_/.test(c) ? 'yyyy-mm-dd hh:mm:ss' : '0.00'))])
        .setValues([COLUMNS.map((c) => ({ user_id: id, email: plain(who.email), name: plain(who.name), created_at: now, last_login: now })[c] ?? '')]);
    } else s.getRange(row, COL.last_login + 1).setValue(now);
    const v = s.getRange(row, 1, 1, COLUMNS.length).getValues()[0], g = (c) => v[COL[c]], saved = g('last_save') !== '';
    return { name: g('name'), at: saved ? { x: g('x'), y: g('y'), z: g('z'), yaw: g('yaw') } : null, hero: g('hero'), items: saved ? JSON.parse(g('items') || '{}') : null, unlocked: list(g('maps_unlocked')), equip: list(g('paid_equip')) };
  });
}

/** nothing a client sends reaches the sheet unchecked */
function clean(s) {
  if (!s || typeof s !== 'object') throw new Refusal('bad_request');
  const num = (v, max) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > max) throw new Refusal('bad_request'); return Math.round(v * 100) / 100; };
  const pairs = (o, name, value) => Object.fromEntries(Object.entries(o ?? {}).slice(0, 60).filter(([k]) => name.test(k)).map(([k, v]) => [k, value(v)]));
  if (!/^[a-z]{1,20}$/.test(s.hero)) throw new Refusal('bad_request');
  return { x: num(s.x, 5000), y: num(s.y, 5000), z: num(s.z, 5000), yaw: num(s.yaw, 1000), hero: s.hero, items: pairs(s.items, /^[a-z]{1,30}$/, (v) => Math.min(99, Math.max(0, Math.floor(Number(v) || 0)))), maps: pairs(s.maps, /^[A-Za-z][A-Za-z ']{0,39}$/, Boolean) };
}

function session(t) {
  const [id, exp, sig] = String(t).split('.');
  if (!sig || sig !== sign(`${id}.${exp}`) || Number(exp) * 1000 < Date.now()) throw new Refusal('signed_out');
  return id;
}

function sheet() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET);
  if (!sameHeader(s)) throw new Error('The header row was changed. Restore it or run setup().');
  return s;
}
function find(s, id) {
  const n = s.getLastRow() - 1, i = n < 1 ? -1 : s.getRange(2, 1, n, 1).getValues().findIndex(([v]) => String(v) === id);
  return i < 0 ? 0 : i + 2;
}
function locked(f) {
  const l = LockService.getScriptLock();
  l.waitLock(15000);
  try { const r = f(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}

const sameHeader = (s) => s.getRange(1, 1, 1, COLUMNS.length).getValues()[0].join() === COLUMNS.join();
const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
/** a name that starts like a formula would be run by the sheet */
const plain = (v) => String(v ?? '').replace(/^[\s=+\-@']+/, '').slice(0, 120);
const prop = (k) => { const v = PropertiesService.getScriptProperties().getProperty(k); if (!v) throw new Error(`Script property ${k} is missing`); return v; };
const web = (bytes) => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
const pad = (s) => s + '='.repeat((4 - (s.length % 4)) % 4);
const sign = (v) => web(Utilities.computeHmacSha256Signature(v, prop('SECRET')));
