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

test('phones render at up to twice the CSS resolution', async () => {
  assert.equal((await load('', true)).pixelRatio, 2);
  assert.equal((await load('', true, 1.5)).pixelRatio, 1.5);
});

test('the saved choice wins over the default, the address over both', async () => {
  globalThis.localStorage = { getItem: () => 'medium' };
  assert.equal((await load('?saved', true)).tier, 'medium');
  assert.equal((await load('?q=ultra&saved', true)).tier, 'ultra');
  delete globalThis.localStorage;
});

test('two loads killed in a row fall back to low, a survived one does not count', async () => {
  const m = new Map(), was = globalThis.addEventListener;
  globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  globalThis.addEventListener = () => {};
  await load('?guard', true);
  const { guardLoad, loadSurvived, pickQuality } = await import('../src/core/quality.ts??guardtrue3');
  guardLoad(); loadSurvived(); guardLoad(); assert.equal(guardLoad(), false); assert.equal(pickQuality().tier, 'high');
  assert.equal(guardLoad(), true); assert.equal(pickQuality().tier, 'low');
  assert.equal(guardLoad(), false);
  delete globalThis.localStorage; globalThis.addEventListener = was;
});

test('every device starts on high, unknown values are ignored', async () => {
  assert.equal((await load('', true)).tier, 'high');
  assert.equal((await load('')).tier, 'high');
  assert.equal((await load('?q=toString')).tier, 'high');
});
