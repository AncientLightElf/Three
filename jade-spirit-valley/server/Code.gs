/**
 * Accounts of Xian Xia, kept in the spreadsheet this script is attached to.
 * The game never touches the sheet. It talks to this script, which checks the Google account behind every request.
 * Setup: README, "Login Google dan database".
 */
const SHEET = 'Db_';
const DAYS = 90;
/**
 * What a new player starts with. Columns are found by their title, so they may stand in any order and others may be added.
 * Upassword and birthday stay empty: Google checks the password, and a password must never be stored in a sheet.
 */
const START = { UID: '', Uname: '', Email: '', LastLogin: '', MapLocations: '', Equipment: '', Mounth: '', Pet: '', UnlockMap: '', TitleQuest: 'Mortal', PointQuest: 0, Lv: 1, Exp: 0, Gold: 0, PayEquipt: '', PK: 0, StarJail: '', FinishJail: '', TotalMati: 0,
  HP: 100, MP: 50, 'Hungry Status': 100, 'Thirsty Status': 100, LockMap: '', Items: '', Hero: '' };
const NUMBERS = ['PointQuest', 'Lv', 'Exp', 'Gold', 'PK', 'TotalMati', 'HP', 'MP', 'Hungry Status', 'Thirsty Status'];

/** Run once by hand: adds the missing columns on the right and creates the key that signs sessions. */
function setup() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET), props = PropertiesService.getScriptProperties(), have = titles(s), missing = Object.keys(START).filter((c) => !have.includes(c));
  if (missing.length) {
    const from = have.length + 1, short = from + missing.length - 1 - s.getMaxColumns();
    if (short > 0) s.insertColumnsAfter(s.getMaxColumns(), short);
    s.getRange(1, from, 1, missing.length).setValues([missing]);
  }
  s.setFrozenRows(1);
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!props.getProperty('CLIENT_ID')) throw new Error('Columns are ready. Now add CLIENT_ID under Project Settings > Script properties.');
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
    const p = player(id);
    if (!p) throw new Refusal('signed_out');
    const known = new Set(list(p.get('UnlockMap'))), names = Object.keys(c.maps); // a place once unlocked stays unlocked
    names.forEach((n) => c.maps[n] && known.add(n));
    // everything else (Lv, Gold, PayEquipt, ...) is decided here or in the sheet, never by the game client
    p.set({ MapLocations: c.at.join(', '), UnlockMap: [...known].join(', '), LockMap: names.filter((n) => !known.has(n)).join(', '), Items: JSON.stringify(c.items), Hero: c.hero });
  });
  return { ok: true };
}

function enter(id, who) {
  return locked(() => {
    const p = player(id) ?? (who && create(id, who));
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
function player(id) {
  const s = sheet(), n = s.getLastRow() - 1, i = n < 1 ? -1 : s.getRange(2, s.col.UID, n, 1).getValues().findIndex(([v]) => String(v) === id);
  return i < 0 ? null : rowOf(s, i + 2);
}
function rowOf(s, row) {
  return { get: (c) => s.getRange(row, s.col[c], 1, 1).getValue(), set: (o) => Object.entries(o).forEach(([c, v]) => s.getRange(row, s.col[c], 1, 1).setValue(v)) };
}
function create(id, who) {
  const s = sheet(), row = s.getLastRow() + 1;
  if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 200);
  for (const c of Object.keys(START)) s.getRange(row, s.col[c], 1, 1).setNumberFormat(c === 'LastLogin' ? 'yyyy-mm-dd hh:mm:ss' : NUMBERS.includes(c) ? '0' : '@');
  const p = rowOf(s, row);
  p.set({ ...START, UID: id, Uname: plain(who.name), Email: plain(who.email) });
  return p;
}

/** nothing a client sends reaches the sheet unchecked */
function clean(s) {
  if (!s || typeof s !== 'object') throw new Refusal('bad_request');
  const num = (v, max) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > max) throw new Refusal('bad_request'); return Math.round(v * 100) / 100; };
  const pairs = (o, name, value) => Object.fromEntries(Object.entries(o ?? {}).slice(0, 60).filter(([k]) => name.test(k)).map(([k, v]) => [k, value(v)]));
  if (!/^[a-z]{1,20}$/.test(s.hero)) throw new Refusal('bad_request');
  return { at: [num(s.x, 5000), num(s.y, 5000), num(s.z, 5000), num(s.yaw, 1000)], hero: s.hero, items: pairs(s.items, /^[a-z]{1,30}$/, (v) => Math.min(99, Math.max(0, Math.floor(Number(v) || 0)))), maps: pairs(s.maps, /^[A-Za-z][A-Za-z ']{0,39}$/, Boolean) };
}

function session(t) {
  const [id, exp, sig] = String(t).split('.');
  if (!sig || sig !== sign(`${id}.${exp}`) || Number(exp) * 1000 < Date.now()) throw new Refusal('signed_out');
  return id;
}

function sheet() {
  const s = SpreadsheetApp.getActive().getSheetByName(SHEET), have = titles(s), col = Object.fromEntries(Object.keys(START).map((c) => [c, have.indexOf(c) + 1])), lost = Object.keys(col).filter((c) => !col[c]);
  if (lost.length) throw new Error(`Missing columns: ${lost.join(', ')}. Restore them or run setup().`);
  return { col, getRange: (...a) => s.getRange(...a), getLastRow: () => s.getLastRow(), getMaxRows: () => s.getMaxRows(), insertRowsAfter: (...a) => s.insertRowsAfter(...a) };
}
function titles(s) { const n = s.getLastColumn(); return n ? s.getRange(1, 1, 1, n).getValues()[0].map((v) => String(v).trim()) : []; }
function locked(f) {
  const l = LockService.getScriptLock();
  l.waitLock(15000);
  try { const r = f(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}

const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
/** a name that starts like a formula would be run by the sheet */
const plain = (v) => String(v ?? '').replace(/^[\s=+\-@']+/, '').slice(0, 120);
const prop = (k) => { const v = PropertiesService.getScriptProperties().getProperty(k); if (!v) throw new Error(`Script property ${k} is missing`); return v; };
const web = (bytes) => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
const pad = (s) => s + '='.repeat((4 - (s.length % 4)) % 4);
const sign = (v) => web(Utilities.computeHmacSha256Signature(v, prop('SECRET')));
