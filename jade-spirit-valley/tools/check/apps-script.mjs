// Runs server/Code.gs outside Google: a sheet in memory and stand-ins for the services it uses.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const CLIENT = 'test.apps.googleusercontent.com';
export const idToken = (claims) => `h.${Buffer.from(JSON.stringify({ aud: CLIENT, iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, ...claims })).toString('base64url')}.good`;

export function appsScript() {
  const rows = [['UID', 'Uname', 'Upassword', 'birthday', 'Email', 'LastLogin', 'MapLocations', 'Equipment', 'Mounth', 'Pet', 'UnlockMap', 'TitleQuest', 'PointQuest', 'Lv', 'Exp', 'Gold', 'PayEquipt', 'PK', 'StarJail', 'FinishJail', 'TotalMati']], cache = new Map(), props = new Map([['CLIENT_ID', CLIENT]]);
  const cell = (r, c) => rows[r - 1]?.[c - 1] ?? '', put = (r, c, v) => { while (rows.length < r) rows.push([]); rows[r - 1][c - 1] = v; };
  const range = (r, c, h = 1, w = 1) => {
    const o = {
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cell(r + i, c + j))), getValue: () => cell(r, c), setValue: (v) => (put(r, c, v), o),
      setValues: (vs) => { if (vs.length !== h || vs.some((v) => v.length !== w)) throw new Error('size of data and range differ'); vs.forEach((v, i) => v.forEach((x, j) => put(r + i, c + j, x))); return o; },
      setNumberFormat: () => o,
    };
    return o;
  };
  const sheet = { getRange: range, getLastRow: () => rows.reduce((n, r, i) => (r.some((v) => v !== undefined && v !== '') ? i + 1 : n), 0), getLastColumn: () => Math.max(0, ...rows.map((r) => r.length)), getMaxRows: () => 1000, getMaxColumns: () => 26, insertRowsAfter() {}, insertColumnsAfter() {}, setFrozenRows() {} };
  const context = vm.createContext({
    console: { error: (e) => { context.lastError = e; } },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: (n) => (n === 'Db_' ? sheet : null) }), flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    UrlFetchApp: { fetch: (url) => { const t = new URL(url).searchParams.get('id_token'), ok = t.endsWith('.good'); return { getResponseCode: () => (ok ? 200 : 400), getContentText: () => (ok ? Buffer.from(t.split('.')[1], 'base64url').toString() : '{}') }; } },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, getUuid: randomUUID, computeDigest: (a, v) => createHash(a).update(v).digest(), computeHmacSha256Signature: (v, k) => createHmac('sha256', k).update(v).digest(),
      base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64').replaceAll('+', '-').replaceAll('/', '_'), base64DecodeWebSafe: (s) => Buffer.from(s, 'base64url'), newBlob: (b) => ({ getDataAsString: () => b.toString() }),
    },
  });
  vm.runInContext(readFileSync(new URL('../../server/Code.gs', import.meta.url), 'utf8'), context);
  context.setup();
  const post = (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  return { rows, context, post };
}
