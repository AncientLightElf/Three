import assert from 'node:assert/strict';
import test from 'node:test';
import { DynamicResolution } from '../src/core/resolution.ts';

const run = (r, fps, samples) => { for (let i = 0; i < samples; i++) r.update(fps(r.scale)); return r.scale; };

test('a slow GPU settles at a resolution it can hold, never below the floor', () => {
  const s = run(new DynamicResolution(0.375, 32, 50), (k) => Math.min(60, 16 / k ** 2), 60);
  assert.ok(s < 0.75 && s > 0.375, `${s}`);
  const r = new DynamicResolution(0.375, 32, 50); let least = 1;
  run(r, (k) => { least = Math.min(least, k); return 4 / k ** 2; }, 200);
  assert.equal(least, 0.375);
});

test('resolution comes back when a lower one does not help', () => {
  assert.equal(run(new DynamicResolution(0.375, 32, 50), () => 25, 14), 1);
});

test('a fast device stays sharp and recovers after a hitch', () => {
  const r = new DynamicResolution(0.375, 32, 50);
  assert.equal(run(r, () => 60, 40), 1);
  run(r, () => 20, 3); assert.ok(r.scale < 1);
  assert.equal(run(r, () => 60, 60), 1);
});
