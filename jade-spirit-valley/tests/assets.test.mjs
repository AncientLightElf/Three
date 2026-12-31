import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { elf } from '../src/heroes/elf.ts';
import { inosuke } from '../src/heroes/inosuke.ts';
import { phoenix } from '../src/heroes/phoenix.ts';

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

test('every spoken line is complete, inside the recording, and every line the game asks for exists', () => {
  const src = readFileSync(new URL('../src/heroes/actor.ts', import.meta.url), 'utf8');
  for (const { id: who, talk, emotes, arts } of [elf, phoenix]) {
    const lines = JSON.parse(readFileSync(new URL(`../public/assets/heroes/${who}/${who}_lines.json`, import.meta.url))), ids = new Set(lines.map((l) => l.id));
    assert.equal(ids.size, lines.length);
    lines.forEach((l, i) => { assert.ok(l.jp && l.ro && l.tr && l.len > 0.2, l.id); if (i) assert.ok(l.at >= lines[i - 1].at + lines[i - 1].len, `${l.id} overlaps`); });
    const asked = [...talk.strike, ...talk.win, ...talk.idle, ...talk.chat.flat(), ...Object.values(talk.places), talk.sage, ...emotes.flatMap((e) => e.lines ?? []), ...arts.flatMap((a) => a.line ?? []), ...src.matchAll(/'(border|portal|land|swim|night|morning|day|evening)'/g).map((m) => m[1])];
    for (const id of asked) assert.ok(ids.has(id), `${who}: ${id}`);
    assert.equal(talk.fidgets.filter((i) => !emotes[i]).length, 0);
  }
});

test('every hero has the clips, the bones and the timing its kit asks for', () => {
  for (const kit of [elf, inosuke, phoenix]) {
    const g = glb(`heroes/${kit.id}/${kit.id}.glb`), nodes = g.nodes.map((n) => n.name), long = new Map(g.animations.map((a) => [a.name, Math.max(...a.samplers.map((s) => g.accessors[s.input].max[0]))]));
    for (const n of ['idle', 'walk', 'run', 'jump', 'fall', 'land']) assert.ok(long.has(n), `${kit.id}: ${n}`);
    for (const { bone } of kit.ribbons) assert.ok(nodes.includes(bone), `${kit.id}: ${bone}`);
    for (const m of [...kit.combo, ...kit.arts, ...kit.emotes]) { assert.ok(long.has(m.clip), `${kit.id}: ${m.clip}`); assert.ok(m.cues.length, `${kit.id}: ${m.clip} has no effect`); for (const [at] of m.cues) assert.ok(at > 0 && at < long.get(m.clip), `${kit.id}: ${m.clip} cue at ${at}`); }
    for (const a of kit.arts) for (const [i, [at]] of (a.shots ?? []).entries()) assert.ok(at <= long.get(a.clip) + 0.01 && (!i || at > a.shots[i - 1][0]), `${kit.id}: ${a.clip} shot ${i}`);
    for (const s of kit.combo) assert.ok((!s.again || s.again[1] < s.again[0]) && s.next < long.get(s.clip) && s.push[1] < long.get(s.clip), `${kit.id}: ${s.clip}`);
  }
  const nodes = glb('heroes/elf/elf.glb').nodes.map((n) => n.name);
  for (const n of ['Face', 'bone_LeftFingers']) assert.ok(nodes.includes(n), n);
});

test('hair and cloth of the phoenix hang from chains the clips leave alone', () => {
  const g = glb('heroes/phoenix/phoenix.glb'), names = g.nodes.map((n) => n.name), tips = names.filter((n) => /^bone_(Hair|Skirt|Sleeve)\w*Tip$/.test(n));
  assert.ok(tips.length >= 9, tips.join());
  for (const t of tips) for (let n = 1; names.includes(t.replace('Tip', n)); n++) assert.ok(!g.animations.some((a) => a.channels.some((c) => names[c.target.node] === t.replace('Tip', n))), t);
  assert.ok(triangles(g) < 65000);
});
