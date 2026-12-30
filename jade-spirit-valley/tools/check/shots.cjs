// usage: node shots.cjs <url> <outdir> <name:t:x:z:height|foot:yaw:pitch[:dist]> ...   deterministic screenshots
const { chromium } = require('playwright');
(async () => {
  const [url, out, ...views] = process.argv.slice(2), scale = Number(process.env.SCALE ?? 1), [w, h] = (process.env.SIZE ?? '960x540').split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const seen = new Set();
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && !seen.has(m.text().slice(0, 200))) { seen.add(m.text().slice(0, 200)); console.log(m.type(), m.text().slice(0, 1800)); } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const t0 = Date.now();
  await p.goto(`${url}?test&q=${process.env.Q ?? 'low'}`);
  await p.waitForFunction(() => document.title === 'ready', null, { timeout: 150000 }).catch(async () => console.log('NOT READY', await p.textContent('#status')));
  console.log('ready', Date.now() - t0, 'ms');
  for (const v of views) {
    const [name, t, x, z, y, yaw, pitch, dist] = v.split(':');
    const s = await p.evaluate(([t, x, z, y, yaw, pitch, dist]) => {
      const g = window.game; g.day.hours = +t; g.orbit.yaw = +yaw; g.orbit.pitch = +pitch; g.orbit.dist = +(dist ?? 4.6);
      if (y.startsWith('foot')) { g.setFree(false); g.player.place(+x, +z, +yaw + Math.PI + 0.4, y[4] ? +y.slice(5) : undefined); for (let i = 0; i < 30; i++) g.step(1 / 30); g.orbit.snap(g.player.eye); g.step(1 / 60); }
      else { g.setFree(true); g.player.place(+x, +z); const c = g.camera; c.position.set(+x, g.hf.height(+x, +z) + +y, +z); c.rotation.set(+pitch, +yaw, 0, 'YXZ'); }
      const a = performance.now(); g.render(0.001); g.render(0.4); g.render(0.4); g.render(0.4); return { ms: Math.round(performance.now() - a), ...g.stats() };
    }, [t, x, z, y, yaw, pitch, dist]);
    await p.screenshot({ path: `${out}/${name}.png`, timeout: 120000 });
    console.log(name, JSON.stringify(s), Date.now() - t0);
  }
  await b.close();
})();
