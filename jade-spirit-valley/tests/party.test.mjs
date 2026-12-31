import assert from 'node:assert/strict';
import test from 'node:test';
import { loudness, readPose, writePose } from '../src/net/party.ts';
import { appsScript } from '../tools/check/apps-script.mjs';

const key = 'k'.repeat(43), tab = (n) => String(n).repeat(16).slice(0, 16);
function crowd(n) {
  const s = appsScript(), who = Array.from({ length: n }, (_, i) => ({ tab: tab(i + 1), token: s.post({ do: 'register', uname: `Player${i}`, key }).token }));
  return { s, who, ask: (i, q) => s.post({ do: 'party', ...who[i], ...q }) };
}

test('a party is found by its code and has four seats', () => {
  const { ask, who, s } = crowd(5), { code } = ask(0, {});
  assert.match(code, /^[A-Z2-9]{6}$/);
  for (const i of [1, 2]) ask(i, { code });
  const r = ask(3, { code });
  assert.deepEqual(r.members, [0, 1, 2, 3].map((i) => ({ tab: who[i].tab, name: `Player${i}` })), 'in the order they came, without ids');
  assert.equal(ask(4, { code }).error, 'full'); assert.deepEqual(ask(3, { code, leave: true }), { ok: true }); assert.equal(ask(4, { code }).members.length, 4);
  assert.equal(s.post({ do: 'party', tab: tab(9), token: 'x.1.y', code }).error, 'signed_out');
});

test('letters reach the addressed member once, signed by the server', () => {
  const { ask, who } = crowd(3), { code } = ask(0, {}); ask(1, { code }); ask(2, { code });
  ask(1, { code, again: true, mail: { [who[0].tab]: 'old' } }); ask(1, { code, again: true, mail: { [who[0].tab]: 'hello', [tab(8)]: 'nobody' } });
  assert.deepEqual(ask(2, { code, again: true }).mail, []); assert.deepEqual(ask(0, { code, again: true }).mail, [{ from: who[1].tab, data: 'hello' }]); assert.deepEqual(ask(0, { code, again: true }).mail, []);
  for (const mail of [{ [who[0].tab]: 'x'.repeat(7001) }, { [who[0].tab]: 5 }]) assert.equal(ask(1, { code, again: true, mail }).error, 'bad_request');
});

test('codes cannot be guessed by trying', () => {
  const { ask } = crowd(2), { code } = ask(0, {});
  for (let i = 0; i < 20; i++) assert.equal(ask(1, { code: `AAAA${'ABCDEFGHJKLMNPQRSTUV'[i]}A` }).error, 'no_party');
  assert.equal(ask(1, { code }).error, 'wait', 'not even the right one is confirmed now');
});

test('a second device takes the seat over, the silent are dropped, a forgotten party is restored', () => {
  const { ask, who, s } = crowd(2), { code } = ask(0, {}); ask(1, { code });
  assert.equal(ask(1, { code, tab: tab(7) }).members.length, 2); assert.equal(ask(1, { code, again: true }).error, 'moved');
  s.context.Date = { now: () => Date.now() + 60000 };
  assert.deepEqual(ask(0, { code, again: true }).members.map((m) => m.tab), [who[0].tab]); ask(0, { code, leave: true });
  assert.equal(ask(1, { code }).error, 'no_party'); assert.equal(ask(1, { code, again: true }).members.length, 1);
});

test('positions of others are checked, voices fade out at 50 m', () => {
  const pose = { x: 1.5, y: 2, z: -3, yaw: 1, speed: 2, vy: 0, moveTime: 0.5, grounded: true, swimming: false, hero: 'elf', move: 'dance', ride: 'sword', pet: '' };
  assert.deepEqual(readPose(writePose(pose, 'near')), { pose, mode: 'near' });
  for (const bad of ['', '{}', 'null', '[1,2]', '[1e9,0,0,0,0,0,0,1,0,"elf","",1]', '["a",0,0,0,0,0,0]', '[null,0,0,0,0,0,0]']) assert.equal(readPose(bad), undefined, bad);
  assert.equal(loudness(3), 1); assert.equal(loudness(50), 0); assert.equal(loudness(80), 0); assert.ok(loudness(10) > loudness(30) && loudness(30) > 0);
});
