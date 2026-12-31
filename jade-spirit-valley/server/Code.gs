/**
 * Accounts of Xian Xia, kept in the spreadsheet this script is attached to.
 * The game never touches the sheet. It talks to this script, which checks who is asking.
 * Setup: README, "Akun dan database".
 */
const SHEET = 'Db_';
const DAYS = 90, NAME = /^[A-Za-z][A-Za-z0-9_]{2,15}$/, KEY = /^[\w-]{43}$/;
/**
 * What a new player starts with. Columns are found by their title, so they may stand in any order and others may be added.
 * Upassword holds a salted hash that is useless without the SECRET of this script, never the password.
 */
const START = { UID: '', Uname: '', Upassword: '', birthday: '', Email: '', LastLogin: '', MapLocations: '', Equipment: '', Mounth: '', Pet: '', UnlockMap: '', TitleQuest: 'Mortal', PointQuest: 0, Lv: 1, Exp: 0, Gold: 0, PayEquipt: '', PK: 0, death_On_PK: 0, Jail_start: '', TotalDeath: 0, Friends: '',
  HP: 100, MP: 50, 'Hungry Status': 100, 'Thirsty Status': 100, LockMap: '', Items: '', Hero: '' };
/** the game cannot do without these; any other column may be renamed or removed */
const NEEDED = ['UID', 'Uname', 'Upassword', 'LastLogin', 'MapLocations', 'UnlockMap', 'HP', 'MP', 'Hungry Status', 'Thirsty Status', 'LockMap', 'Items', 'Hero'];
const NUMBERS = ['PointQuest', 'Lv', 'Exp', 'Gold', 'PK', 'death_On_PK', 'TotalDeath', 'HP', 'MP', 'Hungry Status', 'Thirsty Status'];

/** Run once by hand: adds the missing columns on the right and creates SECRET. Never delete or change that property: every password depends on it. */
function setup() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET), props = PropertiesService.getScriptProperties(), have = titles(s), missing = NEEDED.filter((c) => !have.includes(c));
  if (missing.length) {
    const from = have.length + 1, short = from + missing.length - 1 - s.getMaxColumns();
    if (short > 0) s.insertColumnsAfter(s.getMaxColumns(), short);
    s.getRange(1, from, 1, missing.length).setValues([missing]);
  }
  s.setFrozenRows(1);
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
}

/** opened in a browser: shows that the deployment works */
function doGet() { return ContentService.createTextOutput('Xian Xia account server is running.'); }

function doPost(e) {
  let out;
  try {
    const text = e.postData.contents;
    if (text.length > 12000) throw new Refusal('bad_request');
    const q = JSON.parse(text), acts = { register, login, load, save }, act = Object.hasOwn(acts, q?.do) && acts[q.do];
    if (!act) throw new Refusal('bad_request');
    out = act(q);
  } catch (err) {
    if (!(err instanceof Refusal)) console.error(err);
    out = { error: err instanceof Refusal ? err.message : 'failed' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

class Refusal extends Error {}

/** `key` is derived from the password on the device (PBKDF2), so the password itself never gets here */
function register({ uname, key, email = '', birthday = '' }) {
  if (!NAME.test(uname) || !KEY.test(key) || !/^(|[^\s@]{1,64}@[^\s@]{1,60}\.[^\s@.]{2,20})$/.test(email) || !/^(|(19|20)\d\d-[01]\d-[0-3]\d)$/.test(birthday)) throw new Refusal('bad_request');
  return locked(() => {
    if (byName(uname)) throw new Refusal('taken');
    if (count('register', 3600) > 100) throw new Refusal('wait');
    const id = Utilities.getUuid(), salt = Utilities.getUuid();
    create({ UID: id, Uname: uname, Upassword: `v1.${salt}.${sign(`${salt}.${key}`)}`, Email: plain(email), birthday });
    return { token: issue(id), player: enter(id) };
  });
}

function login({ uname, key }) {
  if (!NAME.test(uname) || !KEY.test(key)) throw new Refusal('wrong');
  return locked(() => {
    const tries = `login ${uname.toLowerCase()}`;
    if (count(tries, 600) > 10) throw new Refusal('wait');
    const p = byName(uname), [v, salt, hash] = String(p?.get('Upassword') ?? '').split('.');
    if (v !== 'v1' || hash !== sign(`${salt}.${key}`)) throw new Refusal('wrong');
    CacheService.getScriptCache().remove(tries);
    const id = String(p.get('UID'));
    return { token: issue(id), player: enter(id) };
  });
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
    const p = player(id);
    if (!p) throw new Refusal('signed_out');
    const known = new Set(list(p.get('UnlockMap'))), names = Object.keys(c.maps); // a place once unlocked stays unlocked
    names.forEach((n) => c.maps[n] && known.add(n));
    // everything else (Lv, Gold, PayEquipt, ...) is decided here or in the sheet, never by the game client
    p.set({ MapLocations: c.at.join(', '), UnlockMap: [...known].join(', '), LockMap: names.filter((n) => !known.has(n)).join(', '), Items: JSON.stringify(c.items), Hero: c.hero });
  });
  return { ok: true };
}

function enter(id) {
  return locked(() => {
    const p = player(id);
    if (!p) throw new Refusal('signed_out');
    p.set({ LastLogin: new Date() });
    const at = list(p.get('MapLocations')).map(Number), saved = at.length === 4 && at.every(Number.isFinite), num = (c) => Number(p.get(c)) || 0;
    return {
      name: String(p.get('Uname')), at: saved ? { x: at[0], y: at[1], z: at[2], yaw: at[3] } : null, hero: String(p.get('Hero')), items: saved ? JSON.parse(p.get('Items') || '{}') : null, unlocked: list(p.get('UnlockMap')), equip: [...list(p.get('Equipment')), ...list(p.get('PayEquipt'))],
      stats: { title: String(p.get('TitleQuest')), lv: num('Lv'), exp: num('Exp'), hp: num('HP'), mp: num('MP'), hungry: num('Hungry Status'), thirsty: num('Thirsty Status'), gold: num('Gold'), point: num('PointQuest') },
    };
  });
}

/** the row of a player, by column title */
const player = (id) => where('UID', (v) => v === id), byName = (name) => where('Uname', (v) => v.toLowerCase() === name.toLowerCase());
function where(column, test) {
  const s = sheet(), n = s.getLastRow() - 1, i = n < 1 ? -1 : s.getRange(2, s.col[column], n, 1).getValues().findIndex(([v]) => test(String(v)));
  return i < 0 ? null : rowOf(s, i + 2);
}
function rowOf(s, row) {
  return { get: (c) => (s.col[c] ? s.getRange(row, s.col[c], 1, 1).getValue() : START[c]), set: (o) => Object.entries(o).forEach(([c, v]) => s.col[c] && s.getRange(row, s.col[c], 1, 1).setValue(v)) };
}
function create(values) {
  const s = sheet(), row = s.getLastRow() + 1;
  if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 200);
  for (const c of Object.keys(START)) if (s.col[c]) s.getRange(row, s.col[c], 1, 1).setNumberFormat(c === 'LastLogin' ? 'yyyy-mm-dd hh:mm:ss' : NUMBERS.includes(c) ? '0' : '@');
  rowOf(s, row).set({ ...START, ...values });
}

/** nothing a client sends reaches the sheet unchecked */
function clean(s) {
  if (!s || typeof s !== 'object') throw new Refusal('bad_request');
  const num = (v, max) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > max) throw new Refusal('bad_request'); return Math.round(v * 100) / 100; };
  const pairs = (o, name, value) => Object.fromEntries(Object.entries(o ?? {}).slice(0, 60).filter(([k]) => name.test(k)).map(([k, v]) => [k, value(v)]));
  if (!/^[a-z]{1,20}$/.test(s.hero)) throw new Refusal('bad_request');
  return { at: [num(s.x, 5000), num(s.y, 5000), num(s.z, 5000), num(s.yaw, 1000)], hero: s.hero, items: pairs(s.items, /^[a-z]{1,30}$/, (v) => Math.min(99, Math.max(0, Math.floor(Number(v) || 0)))), maps: pairs(s.maps, /^[A-Za-z][A-Za-z ']{0,39}$/, Boolean) };
}

function issue(id) { const exp = Math.floor(Date.now() / 1000) + DAYS * 86400; return `${id}.${exp}.${sign(`${id}.${exp}`)}`; }

function session(t) {
  const [id, exp, sig] = String(t).split('.');
  if (!sig || sig !== sign(`${id}.${exp}`) || Number(exp) * 1000 < Date.now()) throw new Refusal('signed_out');
  return id;
}

function sheet() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET), have = titles(s), col = Object.fromEntries(Object.keys(START).map((c) => [c, have.indexOf(c) + 1])), lost = NEEDED.filter((c) => !col[c]);
  if (lost.length) throw new Error(`Missing columns: ${lost.join(', ')}. Restore them or run setup().`);
  return { col, getRange: (...a) => s.getRange(...a), getLastRow: () => s.getLastRow(), getMaxRows: () => s.getMaxRows(), insertRowsAfter: (...a) => s.insertRowsAfter(...a) };
}
function titles(s) { const n = s.getLastColumn(); return n ? s.getRange(1, 1, 1, n).getValues()[0].map((v) => String(v).trim()) : []; }
/** how often something happened within the last `seconds` */
function count(what, seconds) { const c = CacheService.getScriptCache(), n = Number(c.get(what) ?? 0) + 1; c.put(what, String(n), seconds); return n; }

let holding = false;
function locked(f) {
  if (holding) return f();
  const l = LockService.getScriptLock();
  l.waitLock(15000);
  holding = true;
  try { const r = f(); SpreadsheetApp.flush(); return r; } finally { holding = false; l.releaseLock(); }
}

const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
/** a name that starts like a formula would be run by the sheet */
const plain = (v) => String(v ?? '').replace(/^[\s=+\-@']+/, '').slice(0, 120);
const prop = (k) => { const v = PropertiesService.getScriptProperties().getProperty(k); if (!v) throw new Error(`Script property ${k} is missing`); return v; };
const web = (bytes) => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
const sign = (v) => web(Utilities.computeHmacSha256Signature(v, prop('SECRET')));
