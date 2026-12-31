import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { appsScript, idToken } from '../tools/check/apps-script.mjs';

const SUB = '108234567890123456789', VERIFIER = 'v'.repeat(43), challenge = createHash('sha256').update(VERIFIER).digest('base64url');
const state = { x: 12.345, y: 3, z: -40, yaw: 1, hero: 'inosuke', items: { pill: 4, blossom: 1 }, maps: { 'Sky Lake': true, Aldermoor: false } };
const signIn = (s, claims = {}) => { const { code } = s.post({ do: 'login', credential: idToken({ sub: SUB, email: 'a@example.com', name: 'Lin', nonce: challenge, ...claims }), challenge }); return s.post({ do: 'token', code, verifier: VERIFIER }); };
const col = (s, name) => s.rows[1][s.rows[0].indexOf(name)] ?? '';

test('a first login creates a row, saving fills it, and the next visit gets it back', () => {
  const s = appsScript(), a = signIn(s);
  assert.equal(a.player.at, null); assert.equal(a.player.items, null); assert.equal(col(s, 'UID'), SUB);
  assert.deepEqual(s.post({ do: 'save', token: a.token, state }), { ok: true });
  const { player } = s.post({ do: 'load', token: a.token });
  assert.deepEqual(player.at, { x: 12.35, y: 3, z: -40, yaw: 1 }); assert.deepEqual(player.items, state.items); assert.equal(player.hero, 'inosuke'); assert.deepEqual(player.unlocked, ['Sky Lake']);
  assert.equal(col(s, 'LockMap'), 'Aldermoor'); assert.ok(Date.now() - new Date(col(s, 'LastLogin')) < 5000); assert.equal(col(s, 'Upassword'), '');
  signIn(s); assert.equal(s.rows.length, 2, 'one row per account');
});

test('unlocked places stay unlocked and offline progress is stored on load', () => {
  const s = appsScript(), { token } = signIn(s);
  s.post({ do: 'save', token, state });
  const { player } = s.post({ do: 'load', token, state: { ...state, x: 99, maps: { 'Sky Lake': false, Aldermoor: true } } });
  assert.equal(player.at.x, 99); assert.deepEqual(player.unlocked.sort(), ['Aldermoor', 'Sky Lake']); assert.equal(col(s, 'LockMap'), '');
});

test('bought equipment can only be granted in the sheet', () => {
  const s = appsScript(), { token } = signIn(s);
  s.post({ do: 'save', token, state: { ...state, PayEquipt: 'Jade Sword', equip: ['Jade Sword'] } });
  assert.equal(col(s, 'PayEquipt'), '');
  s.rows[1][s.rows[0].indexOf('PayEquipt')] = 'Jade Sword, Moon Robe';
  s.post({ do: 'save', token, state });
  assert.deepEqual(s.post({ do: 'load', token }).player.equip, ['Jade Sword', 'Moon Robe']);
});

test('forged, foreign, expired and replayed logins are refused', () => {
  const s = appsScript(), login = (claims, cut = '') => s.post({ do: 'login', credential: idToken({ sub: SUB, nonce: challenge, ...claims }) + cut, challenge }).error;
  assert.equal(login({}, 'x'), 'signed_out'); assert.equal(login({ aud: 'other' }), 'signed_out'); assert.equal(login({ iss: 'https://evil.example' }), 'signed_out'); assert.equal(login({ exp: 1 }), 'signed_out'); assert.equal(login({ nonce: 'other' }), 'signed_out');
  const { code } = s.post({ do: 'login', credential: idToken({ sub: SUB, nonce: challenge }), challenge });
  assert.equal(s.post({ do: 'token', code, verifier: 'stolen' }).error, 'signed_out'); assert.equal(s.post({ do: 'token', code, verifier: VERIFIER }).error, 'signed_out', 'a code works once');
  const { token } = signIn(s), [, exp, sig] = token.split('.');
  for (const t of [`1${token}`, `${SUB}.${+exp + 1}.${sig}`, `${SUB}.${exp}`, '', null]) assert.equal(s.post({ do: 'load', token: t }).error, 'signed_out');
});

test('bad input never reaches the sheet', () => {
  const s = appsScript(), { token } = signIn(s, { name: '=IMPORTXML("https://evil.example")', email: '+1@example.com' });
  assert.ok(!/^[=+\-@]/.test(col(s, 'Uname')) && !/^[=+\-@]/.test(col(s, 'Email')));
  for (const bad of [{ x: 'NaN' }, { x: 1e9 }, { hero: '=1' }, { hero: 7 }]) assert.equal(s.post({ do: 'save', token, state: { ...state, ...bad } }).error, 'bad_request');
  for (const q of ['{', 'null', '{"do":"setup"}', '{"do":"constructor"}', JSON.stringify({ do: 'save', token, state: 5 }), 'x'.repeat(13000)]) assert.ok(s.post(q).error, q.slice(0, 40));
  assert.deepEqual(s.post({ do: 'save', token, state: { ...state, items: { pill: 1e9, '=x': 3, blossom: -2 }, maps: { '=1+1': true, 'Sky Lake': true } } }), { ok: true });
  assert.equal(col(s, 'Items'), '{"pill":99,"blossom":0}'); assert.equal(col(s, 'UnlockMap'), 'Sky Lake');
});

test('a new player gets starting values; the game client cannot raise them, the sheet can', () => {
  const s = appsScript(), a = signIn(s), start = { title: 'Mortal', lv: 1, exp: 0, hp: 100, mp: 50, hungry: 100, thirsty: 100, gold: 0, point: 0 };
  assert.equal(a.player.name, 'Lin'); assert.deepEqual(a.player.stats, start);
  s.post({ do: 'save', token: a.token, state: { ...state, Gold: 999, stats: { ...start, gold: 999, lv: 99 } } });
  assert.deepEqual(s.post({ do: 'load', token: a.token }).player.stats, start);
  s.rows[1][s.rows[0].indexOf('Gold')] = 50; assert.equal(s.post({ do: 'load', token: a.token }).player.stats.gold, 50);
});

test('setup keeps the columns of the owner, and they may be moved', () => {
  const s = appsScript(), n = s.rows[0].length; assert.equal(s.rows[0].slice(0, 3).join(), 'UID,Uname,Upassword'); s.context.setup(); assert.equal(s.rows[0].length, n); assert.equal(new Set(s.rows[0]).size, n);
  const { token } = signIn(s); s.rows.forEach((r) => { while (r.length < n) r.push(''); r.reverse(); });
  assert.deepEqual(s.post({ do: 'save', token, state }), { ok: true }); assert.equal(s.post({ do: 'load', token }).player.at.x, 12.35);
});

test('a missing column stops writes', () => { const s = appsScript(), { token } = signIn(s), before = JSON.stringify(s.rows[1]); s.rows[0][s.rows[0].indexOf('Hero')] = 'x'; assert.equal(s.post({ do: 'save', token, state }).error, 'failed'); assert.equal(JSON.stringify(s.rows[1]), before); });
