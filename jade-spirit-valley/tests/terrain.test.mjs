import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const dir = new URL('../public/assets/terrain/', import.meta.url), L = JSON.parse(readFileSync(new URL('layout.json', dir)));
const raw = readFileSync(new URL('height.bin', dir)), h = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2), cell = L.size / L.n;
const height = (x, z) => { const c = (v) => Math.min(L.n - 1, Math.max(0, Math.round((v + L.size / 2) / cell))); return (h[c(z) * L.n + c(x)] / 65535) * (L.hmax - L.hmin) + L.hmin; };

test('baked maps have the size the loader expects', () => {
  const n2 = L.n * L.n;
  assert.equal(raw.length, n2 * 2);
  assert.equal(statSync(new URL('farm.bin', dir)).size, n2 * 2);
  assert.equal(statSync(new URL('mask.bin', dir)).size % 4, 0);
  assert.equal(statSync(new URL('shadow.bin', dir)).size % L.arc.length, 0);
});

test('the river level never climbs downstream', () => {
  for (let i = 1; i < L.level.length; i++) assert.ok(L.level[i] <= L.level[i - 1] + 1e-3, `z = ${L.levelZ0 + i}`);
});

test('places the player can arrive at are dry and near the ground', () => {
  assert.ok(height(...L.spawn) > L.cove[1]);
  assert.equal(L.portals.length, 8);
  for (const [name, x, y, z] of L.portals) { assert.ok(y > L.sea + 1, name); assert.ok(Math.abs(height(x, z) - y) < 4, `${name}: ${height(x, z)} vs ${y}`); }
});

test('settlements stay far apart', () => {
  const p = [L.village, L.medieval, L.town, [L.elven[0], L.elven[3]]];
  p.forEach((a, i) => p.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 400)));
});

test('Qingyun garden: everything stands on the terrace and nothing rooted stands in the pond', () => {
  const Q = JSON.parse(readFileSync(new URL('../public/assets/models/qingyun/qingyun.json', import.meta.url), 'utf8')), [a, b, cz, e] = Q.outline;
  const rim = (x, z) => ((Math.abs(x) / a) ** e + (Math.abs(z - cz) / b) ** e) ** (1 / e);
  for (const [k, l] of Object.entries(Q.place)) for (const [x, y, z, , s] of l) {
    assert.ok([x, y, z, s].every(Number.isFinite) && s > 0, k);
    assert.ok(rim(x, z) < 1, `${k} ${x} ${z} outside the rim`);
    if (/tuft|lily|azalea|shrub|bamboo|bodhi|willow|peach|pine|house|portal/.test(k)) assert.ok(y > Q.level - 0.2, `${k} ${x} ${z} under water`);
  }
  assert.equal(Q.place.portal.length, 1);
  assert.ok(Q.water.i.every((i) => i < Q.water.p.length / 3));
});
