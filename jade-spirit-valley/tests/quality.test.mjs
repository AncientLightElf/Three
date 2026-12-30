import assert from 'node:assert/strict';
import test from 'node:test';

const load = async (query, coarse = false, dpr = 3) => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: coarse }), location: { search: query }, devicePixelRatio: dpr });
  return (await import(`../src/core/quality.ts?${query}${coarse}${dpr}`)).pickQuality();
};
const tiers = ['low', 'medium', 'high', 'ultra'];

test('presets never get cheaper with a higher tier', async () => {
  const q = await Promise.all(tiers.map((t) => load(`?q=${t}`)));
  for (let i = 1; i < q.length; i++) {
    for (const k of ['msaa', 'shadowSize', 'shadowRadius', 'lawn', 'litter', 'impostor', 'scatterDensity', 'lod', 'anisotropy']) assert.ok(q[i][k] >= q[i - 1][k], `${tiers[i]}.${k}`);
    q[i].grass.forEach((n, r) => assert.ok(n >= q[i - 1].grass[r], `${tiers[i]}.grass[${r}]`));
  }
});

test('low leaves every expensive effect off', async () => {
  const q = await load('?q=low');
  for (const k of ['ssr', 'godrays', 'bloom', 'cliffDetail']) assert.equal(q[k], false, k);
  assert.equal(q.msaa, 0);
  assert.equal(q.pixelRatio, 1);
});

test('touch devices start on low, desktops on high, unknown values are ignored', async () => {
  assert.equal((await load('', true)).tier, 'low');
  assert.equal((await load('')).tier, 'high');
  assert.equal((await load('?q=toString')).tier, 'high');
});
