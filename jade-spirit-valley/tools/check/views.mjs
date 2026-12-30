// usage: node tools/check/views.mjs <url> <outdir> <tag>   four fixed viewpoints: screenshot, frame time, draw calls, triangles
// env: Q = quality preset, TIME=1 measures frame time at 320x180 instead of taking pictures, ONLY=name,name
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const VIEWS = {
  tanah: { t: 10, x: 206, z: 500, y: 0.75, yaw: 0.15, pitch: -0.22 },
  mata: { t: 10, x: 442, z: -73, foot: true, yaw: 0.1, pitch: -0.05 },
  hutan: { t: 10, x: 128, z: 392, y: 1.7, yaw: 0.75, pitch: 0.03 },
  lembah: { t: 10, x: 110, z: 420, y: 30, yaw: 0.05, pitch: -0.02 },
};
const [url, out, tag] = process.argv.slice(2), q = process.env.Q ?? 'high', time = process.env.TIME === '1', only = process.env.ONLY?.split(',');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: time ? { width: 320, height: 180 } : { width: 960, height: 540 } });
const seen = new Set();
p.on('console', (m) => { const s = m.text().slice(0, 1500); if (m.type() === 'error' && !seen.has(s)) { seen.add(s); console.log('ERROR', s); } });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto(`${url}?test&q=${q}`);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
for (const [name, v] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  const s = await p.evaluate(([v, time]) => {
    const g = window.game, gl = g.renderer.getContext(), px = new Uint8Array(4);
    g.day.hours = v.t; g.orbit.yaw = v.yaw; g.orbit.pitch = v.pitch; g.orbit.dist = 4.6;
    g.setFree(!v.foot); g.player.place(v.x, v.z, v.yaw + Math.PI + 0.4);
    if (v.foot) { for (let i = 0; i < 30; i++) g.step(1 / 30); g.orbit.snap(g.player.eye); g.step(1 / 60); }
    else { g.camera.position.set(v.x, g.hf.height(v.x, v.z) + v.y, v.z); g.camera.rotation.set(v.pitch, v.yaw, 0, 'YXZ'); }
    for (let i = 0; i < (time ? 1 : 3); i++) g.render(0.3);
    const ms = [];
    for (let i = 0; i < (time ? 5 : 1); i++) { const a = performance.now(); g.render(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - a); }
    return { ms: ms.sort((a, b) => a - b)[time ? 2 : 0], ...g.stats() };
  }, [v, time]);
  if (!time) await p.screenshot({ path: `${out}/${tag}_${name}.png`, timeout: 60000 });
  console.log(`${tag} ${q} ${name.padEnd(7)} ${s.ms.toFixed(0).padStart(5)} ms  ${String(s.calls).padStart(4)} draw  ${(s.tri / 1e6).toFixed(2)} M tri`);
}
await b.close();
