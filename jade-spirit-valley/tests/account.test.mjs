import assert from 'node:assert/strict';
import test from 'node:test';
import { appsScript } from '../tools/check/apps-script.mjs';

const key = 'k'.repeat(43);
const state = { x: 12.345, y: 3, z: -40, yaw: 1, hero: 'inosuke', items: { pill: 4, blossom: 1 }, maps: { 'Sky Lake': true, Aldermoor: false } };
const signIn = (s, more = {}) => s.post({ do: 'register', uname: 'Lin', key, email: 'a@example.com', birthday: '2001-02-03', ...more });
const col = (s, name) => s.rows[1][s.rows[0].indexOf(name)] ?? '';

test('registering creates a row, saving fills it, and the next visit gets it back', () => {
  const s = appsScript(), a = signIn(s);
  assert.equal(a.player.at, null); assert.ok(col(s, 'UID')); assert.equal(col(s, 'Uname'), 'Lin'); assert.equal(col(s, 'Email'), 'a@example.com'); assert.equal(col(s, 'birthday'), '2001-02-03');
  assert.deepEqual(s.post({ do: 'save', token: a.token, state }), { ok: true });
  const { player } = s.post({ do: 'load', token: a.token });
  assert.deepEqual(player.at, { x: 12.35, y: 3, z: -40, yaw: 1 }); assert.deepEqual(player.unlocked, ['Sky Lake']);
  assert.ok(Date.now() - new Date(col(s, 'LastLogin')) < 5000);
  assert.equal(signIn(s, { uname: 'lIN' }).error, 'taken'); assert.equal(s.rows.length, 2, 'one row per account');
  assert.equal(s.post({ do: 'login', uname: 'LIN', key }).player.at.x, 12.35);
});

test('unlocked places stay unlocked and offline progress is stored on load', () => {
  const s = appsScript(), { token } = signIn(s);
  s.post({ do: 'save', token, state });
  const { player } = s.post({ do: 'load', token, state: { ...state, x: 99, maps: { 'Sky Lake': false, Aldermoor: true } } });
  assert.equal(player.at.x, 99); assert.deepEqual(player.unlocked.sort(), ['Aldermoor', 'Sky Lake']);
});

test('bought equipment can only be granted in the sheet', () => {
  const s = appsScript(), { token } = signIn(s);
  s.post({ do: 'save', token, state: { ...state, PayEquipt: 'Jade Sword', equip: ['Jade Sword'] } });
  assert.equal(col(s, 'PayEquipt'), '');
  s.rows[1][s.rows[0].indexOf('PayEquipt')] = 'Jade Sword, Moon Robe';
  s.post({ do: 'save', token, state });
  assert.deepEqual(s.post({ do: 'load', token }).player.equip, ['Jade Sword', 'Moon Robe']);
});

test('only the right password opens an account, and guessing is stopped', () => {
  const s = appsScript(), login = (k, uname = 'Lin') => s.post({ do: 'login', uname, key: k }); signIn(s);
  assert.ok(col(s, 'Upassword').startsWith('v1.') && !col(s, 'Upassword').includes(key), 'the sheet holds a hash only');
  signIn(s, { uname: 'Mei' }); assert.notEqual(s.rows[1][2], s.rows[2][2], 'same password, other hash');
  assert.equal(login('x'.repeat(43)).error, 'wrong'); assert.equal(login(key, 'Nobody').error, 'wrong'); assert.ok(login(key).token);
  s.rows[2][2] = ''; assert.equal(login(key, 'Mei').error, 'wrong', 'an emptied password opens nothing');
  for (let i = 0; i < 10; i++) login('x'.repeat(43)); assert.equal(login(key).error, 'wait');
});

test('forged and expired sessions are refused', () => {
  const s = appsScript(), { token } = signIn(s), [id, exp, sig] = token.split('.');
  for (const t of [`1${token}`, `${id}.${+exp + 1}.${sig}`, `${id}.1.${sig}`, `${id}.${exp}`, '', null]) assert.equal(s.post({ do: 'load', token: t }).error, 'signed_out');
});

test('bad input never reaches the sheet', () => {
  const s = appsScript(), { token } = signIn(s);
  for (const bad of [{ uname: '=1+1' }, { uname: 'ab' }, { uname: 'a b c' }, { uname: 5 }, { uname: 'New', key: 'short' }, { uname: 'New', email: 'nope' }, { uname: 'New', birthday: '=NOW()' }]) assert.ok(signIn(s, bad).error, JSON.stringify(bad));
  assert.equal(s.rows.length, 2); signIn(s, { uname: 'New', email: '=x@example.com' }); assert.equal(s.rows[2][s.rows[0].indexOf('Email')], 'x@example.com');
  for (const bad of [{ x: 'NaN' }, { x: 1e9 }, { yaw: null }]) assert.equal(s.post({ do: 'save', token, state: { ...state, ...bad } }).error, 'bad_request');
  for (const q of ['{', 'null', '{"do":"setup"}', '{"do":"constructor"}', JSON.stringify({ do: 'save', token, state: 5 }), 'x'.repeat(13000)]) assert.ok(s.post(q).error, q.slice(0, 40));
  assert.deepEqual(s.post({ do: 'save', token, state: { ...state, maps: { '=1+1': true, 'Sky Lake': true } } }), { ok: true });
  assert.equal(col(s, 'UnlockMap'), 'Sky Lake');
});

test('a new player gets starting values; the game client cannot raise them, the sheet can', () => {
  const s = appsScript(), a = signIn(s), start = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 };
  assert.equal(a.player.name, 'Lin'); assert.deepEqual(a.player.stats, start);
  s.post({ do: 'save', token: a.token, state: { ...state, Gold: 999, stats: { ...start, gold: 999, lv: 99 } } });
  assert.deepEqual(s.post({ do: 'load', token: a.token }).player.stats, start);
  s.rows[1][s.rows[0].indexOf('Gold')] = 50; assert.equal(s.post({ do: 'load', token: a.token }).player.stats.gold, 50);
});

test('setup keeps the columns of the owner, and they may be moved', () => {
  const s = appsScript(), n = s.rows[0].length; assert.equal(n, 22, 'nothing is added'); assert.equal(s.rows[0].slice(0, 3).join(), 'UID,Uname,Upassword'); s.context.setup(); assert.equal(s.rows[0].length, n); assert.equal(new Set(s.rows[0]).size, n);
  const { token } = signIn(s); s.rows.forEach((r) => { while (r.length < n) r.push(''); r.reverse(); });
  assert.deepEqual(s.post({ do: 'save', token, state }), { ok: true }); assert.equal(s.post({ do: 'load', token }).player.at.x, 12.35);
});

test('columns the game can do without may be removed', () => {
  const s = appsScript(); for (const c of ['Gold', 'Friends', 'PayEquipt', 'Email']) s.rows[0][s.rows[0].indexOf(c)] = `old ${c}`;
  const { token, player } = signIn(s); assert.equal(player.stats.gold, 0); assert.deepEqual(s.post({ do: 'save', token, state }), { ok: true });
});

test('a missing column stops writes', () => { const s = appsScript(), { token } = signIn(s), before = JSON.stringify(s.rows[1]); s.rows[0][s.rows[0].indexOf('UnlockMap')] = 'x'; assert.equal(s.post({ do: 'save', token, state }).error, 'failed'); assert.equal(JSON.stringify(s.rows[1]), before); });

test('an account keeps its one hero, on every device', () => {
  const s = appsScript(), { token, player } = signIn(s), { hero, ...old } = state;
  assert.equal(player.hero, ''); const load = () => s.post({ do: 'load', token }).player.hero;
  s.post({ do: 'save', token, state: old }); assert.equal(load(), '', 'games that do not tell the hero change nothing');
  s.post({ do: 'save', token, state }); assert.equal(load(), hero); s.post({ do: 'save', token, state: old }); assert.equal(load(), hero);
  s.post({ do: 'save', token, state: { ...state, hero: '=1+1' } }); assert.equal(load(), hero);
  assert.equal(s.post({ do: 'login', uname: 'Lin', key }).player.hero, hero); assert.equal(signIn(s, { uname: 'Mei' }).player.hero, '');
});
