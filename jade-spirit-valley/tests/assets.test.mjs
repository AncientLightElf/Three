import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../public/assets/', import.meta.url), files = readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/')), docs = readFileSync(new URL('../docs/ASSETS.md', import.meta.url), 'utf8');
const glb = (f) => {
  const b = readFileSync(new URL(f, root));
  assert.equal(b.toString('latin1', 0, 4), 'glTF', f);
  assert.equal(b.readUInt32LE(8), b.length, `${f}: truncated`);
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
};
const triangles = (g) => g.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);

test('every GLB is complete and has named materials', () => {
  for (const f of files.filter((f) => f.endsWith('.glb'))) { const g = glb(f); assert.ok(triangles(g) > 0, f); g.materials.forEach((m) => assert.ok(m.name, f)); }
});

test('reduced detail levels are really reduced', () => {
  for (const f of files.filter((f) => f.endsWith('_lod0.glb'))) for (let i = 1, a = f; files.includes(f.replace('lod0', `lod${i}`)); i++) { const b = f.replace('lod0', `lod${i}`); assert.ok(triangles(glb(b)) < triangles(glb(a)) * 0.6, b); a = b; }
});

test('PBR sets are complete', () => {
  for (const f of files.filter((f) => /_diff\.webp$/.test(f) && !f.includes('foliage'))) for (const k of ['nor', 'arm']) assert.ok(files.includes(f.replace('_diff', `_${k}`)), `${f} without ${k}`);
});

test('every asset is listed in docs/ASSETS.md', () => {
  for (const f of files.filter((f) => /\.\w+$/.test(f))) {
    const base = f.split('/').pop().replace(/(_lod\d|_low)?\.\w+$/, '').replace(/_(diff|nor|arm|alpha)$/, '');
    assert.ok(docs.includes(`\`${base}\``), base);
  }
});
