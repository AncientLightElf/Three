// usage: node tools/check/play.mjs <url>   movement, collision and UI checks driven through the real input layer
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
let bad = 0;
const ok = (n, c, info = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, info); };
const ready = (p) => p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const run = (p, keys, sec, set) => p.evaluate(([keys, sec, set]) => {
  const g = window.game; if (set) { g.player.place(...set.p); g.orbit.yaw = set.yaw; }
  const y0 = g.player.p.toArray(); let top = -1e9, sp = 0; const down = (t, c) => dispatchEvent(new KeyboardEvent(t, { code: c, bubbles: true }));
  keys.forEach((k) => down('keydown', k)); for (let i = 0; i < sec * 60; i++) { g.step(1 / 60); top = Math.max(top, g.player.p.y); sp = Math.max(sp, g.player.motion.speed); } keys.forEach((k) => down('keyup', k));
  const q = g.player.p.toArray(); return { from: y0, to: q, d: Math.hypot(q[0] - y0[0], q[2] - y0[2]), top, sp, ground: g.hf.height(q[0], q[2]), m: { ...g.player.motion } };
}, [keys, sec, set]);
(async () => {
  const url = process.argv[2], b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } });
  p.on('pageerror', (e) => ok('no page error', false, e.message));
  p.on('console', (m) => { if (m.type() === 'error') ok('no console error', false, m.text().slice(0, 300)); });
  await p.goto(`${url}?test&q=low`); await ready(p);
  const L = await p.evaluate(() => window.game.hf.layout), town = L.medieval;
  let r = await run(p, ['KeyW'], 2, { p: [town[0], town[1] + 60], yaw: 0 }); ok('walk', r.d > 3.5 && r.d < 5 && r.to[2] < r.from[2], r.d.toFixed(2));
  r = await run(p, ['KeyW', 'ShiftLeft'], 2, { p: [town[0], town[1] + 60], yaw: 0 }); ok('sprint', r.d > 11, r.d.toFixed(2));
  r = await run(p, ['KeyD'], 2, { p: [town[0], town[1] + 60], yaw: 0 }); ok('strafe right is +x when looking north', r.to[0] - r.from[0] > 3);
  r = await run(p, ['Space'], 1.5, { p: [town[0], town[1] + 60], yaw: 0 }); ok('jump', r.top - r.from[1] > 1 && r.top - r.from[1] < 1.7 && r.m.grounded, (r.top - r.from[1]).toFixed(2));
  r = await run(p, ['KeyW', 'ShiftLeft'], 6, { p: [town[0] + 70 * Math.cos(0.75), town[1] + 70 * Math.sin(0.75)], yaw: Math.atan2(-Math.cos(0.75), -Math.sin(0.75)) }); const dw = Math.hypot(r.to[0] - town[0], r.to[2] - town[1]); ok('town wall blocks', dw < town[2], dw.toFixed(1));
  const v = L.village; r = await run(p, ['KeyW', 'ShiftLeft'], 6, { p: [v[0], v[1] - 34], yaw: 0 }); const dv = Math.hypot(r.to[0] - v[0], r.to[2] - v[1]); ok('village fence blocks', dv < v[2] + 0.5, dv.toFixed(1));
  r = await run(p, ['KeyW', 'ShiftLeft'], 5, { p: [v[0] - 34, v[1]], yaw: Math.PI / 2 }); ok('village gate is passable', r.to[0] < v[0] - v[2] - 4, r.to[0].toFixed(1));
  const c = L.cave; r = await run(p, ['KeyW'], 9, { p: [c[0], c[2] + 2], yaw: 0 }); ok('cave can be entered', r.to[2] < c[2] - 12 && Math.abs(r.to[1] - c[1]) < 3 && r.ground > r.to[1] + 8, r.to.map((x) => x.toFixed(1)).join());
  const pv = L.pavilion; r = await run(p, ['KeyW'], 5, { p: [pv[0] + 12 * Math.sin(0.25), pv[2] + 12 * Math.cos(0.25)], yaw: 0.25 }); ok('pavilion steps climb', r.top > pv[1] + 0.5, (r.top - pv[1]).toFixed(2));
  const la = L.lakes[0]; r = await run(p, ['KeyW'], 4, { p: [la[0] - 60, la[1]], yaw: 0 }); ok('swims in the lake', r.m.swimming && Math.abs(r.to[1] - la[4]) < 1.9, (r.to[1] - la[4]).toFixed(2));
  const br = L.bridges[0]; r = await run(p, ['KeyW'], 11, { p: [br[0] + Math.sin(br[2]) * 15, br[1] + Math.cos(br[2]) * 15], yaw: br[2] }); ok('bridge crossed dry', r.d > 20 && !r.m.swimming, r.d.toFixed(1));
  r = await run(p, ['KeyW', 'ShiftLeft'], 5, { p: [L.town[0] - 52, L.town[1] + L.town[3] - 6], yaw: Math.PI }); ok('dock carries the player over water', r.to[1] > 1.2 && r.to[2] > L.town[1] + L.town[3] + 12, r.to.map((x) => x.toFixed(1)).join());
  r = await run(p, ['KeyW', 'ShiftLeft'], 5, { p: [-1000, -468], yaw: Math.PI / 2 }); ok('soft border', r.to[0] >= -1006.1, r.to[0].toFixed(1));
  const tall = await p.evaluate(() => { const g = window.game; let worst = 0; for (let k = 0; k < 40; k++) { const x = -900 + 41 * k, z = -700 + 29 * k; g.player.place(x, z); for (let i = 0; i < 40; i++) g.step(1 / 60); worst = Math.max(worst, g.hf.height(g.player.p.x, g.player.p.z) - g.player.p.y); } return worst; }); ok('never below ground on 40 spots', tall < 0.05, tall.toFixed(3));
  // moves and expressions
  const act = (code, s, first = true) => p.evaluate(([code, s, first]) => {
    const g = window.game; if (first) { g.input.clear?.(); g.player.place(g.hf.layout.medieval[0], g.hf.layout.medieval[1] + 60); g.elf.stop(); for (let i = 0; i < 30; i++) g.step(1 / 60); }
    const x = g.player.p.clone(); window.dispatchEvent(new KeyboardEvent('keydown', { code })); window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    for (let i = 0; i < s * 60; i++) g.step(1 / 60);
    return { move: g.elf.move, face: g.elf.face.mesh.visible, d: g.player.p.distanceTo(x), text: document.querySelector('#caption b').textContent };
  }, [code, s, first]);
  let a1 = await act('KeyJ', 0.3); ok('J strikes with the staff', a1.move === 'hit1' && a1.d > 0.1 && a1.face, JSON.stringify(a1));
  for (const n of [2, 3, 4]) { await act('KeyJ', 0.05, false); a1 = await act('KeyZ', n === 2 ? 0.5 : 0.62, false); ok(`combo goes on to strike ${n}`, a1.move === `hit${n}`, a1.move); }
  a1 = await act('KeyZ', 3, false); ok('combo ends by itself', !a1.move);
  for (const [i, n] of ['dance', 'hair', 'angry', 'shy', 'tease', 'yandere'].entries()) { a1 = await act(`Digit${i + 1}`, 1.4); ok(`expression: ${n}`, a1.move === n && a1.face && a1.text.length > 1, a1.text); }
  await act('Digit1', 6); a1 = await p.evaluate(() => window.game.elf.move); ok('dance loops', a1 === 'dance'); a1 = await act('Digit1', 0.5, false); ok('dance stops on the same key', !a1.move);
  await act('KeyF', 1); r = await run(p, ['KeyW'], 1.5, { p: [town[0], town[1] + 60], yaw: 0 }); ok('walking cancels a form', r.d > 2 && !(await p.evaluate(() => window.game.elf.move)), r.d.toFixed(2));
  // portal
  const po = L.portals[0]; r = await run(p, ['KeyW'], 2.4, { p: [po[1], po[3] + 3.6], yaw: 0 }); ok('portal opens menu', await p.evaluate(() => window.game.hud.menuOpen), r.to.map((x) => x.toFixed(1)).join());
  await p.click('#portal li:nth-child(2) button'); await p.waitForTimeout(900);
  const at = await p.evaluate(() => window.game.player.p.toArray()); ok('portal teleports', Math.hypot(at[0] - L.portals[2][1], at[2] - L.portals[2][3]) < 7, at.map((x) => x.toFixed(0)).join());
  // Qingyun Peak
  await p.evaluate(() => window.game.teleport(window.game.hf.layout.portals.findIndex(([n]) => n === 'Puncak Qingyun'))); await p.waitForTimeout(900);
  const qy = L.portals.find(([n]) => n === 'Puncak Qingyun'), top = qy[2], th = Math.PI + 0.477, w = (x, z) => [-222 + x * Math.cos(th) + z * Math.sin(th), -736 - x * Math.sin(th) + z * Math.cos(th)], face = (x, z) => { const [a, c] = w(x, z), [o, q] = w(0, 0); return Math.atan2(o - a, q - c); };
  r = await run(p, [], 1); ok('arrives on Qingyun Peak', r.m.grounded && Math.abs(r.to[1] - top) < 1.5, r.to.map((x) => x.toFixed(1)).join());
  for (const [n, x, z] of [['left', -1, 0], ['right', 1, 0], ['front', 0.3, -1]]) { r = await run(p, ['KeyW', 'ShiftLeft', 'Space'], 5, { p: [...w(x * 34, z * 20 - 2), 0, top + 3], yaw: face(x, z) }); ok(`peak rim holds the player: ${n}`, r.to[1] > top - 3, r.to[1].toFixed(1)); }
  r = await run(p, [], 1.5, { p: [...w(6, 5), 0, top + 1], yaw: 0 }); ok('garden pond has a bed', r.to[1] > top - 2 && r.to[1] < top - 0.6, (r.to[1] - top).toFixed(2));
  r = await run(p, ['KeyW'], 8, { p: [...w(1.5, -15), 0, top + 0.6], yaw: face(1, 0) }); ok('arch bridge can be crossed', r.top > top + 1.7 && r.d > 14, `${(r.top - top).toFixed(2)} ${r.d.toFixed(1)}`);
  r = await run(p, [], 1, { p: [...w(24.5, -12.8), 0, top + 5.4], yaw: 0 }); ok('peak pavilion floor', r.m.grounded && r.to[1] > top + 4, (r.to[1] - top).toFixed(2));
  await p.keyboard.press('KeyM'); ok('M opens map', await p.isVisible('#world canvas')); await p.keyboard.press('KeyM');
  await p.close();
  // real start flow, touch
  const ctx = await b.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }), t = await ctx.newPage(); t.on('pageerror', (e) => ok('no touch page error', false, e.message));
  await t.goto(`${url}?debug&q=low`); await t.waitForSelector('#enter:not([hidden])', { timeout: 90000 }); await t.tap('#enter'); await t.waitForTimeout(1500);
  const pos = async () => (await t.textContent('#debug')).split('\n')[2].split(' ').map(Number), a = await pos();
  const cdp = await ctx.newCDPSession(t); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 130, y: 250 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 130, y: 195 }] }); for (let i = 0, q = a; i < 16 && Math.hypot(q[0] - a[0], q[2] - a[2]) <= 1.2; i++) { await t.waitForTimeout(700); q = await pos(); }
  if (process.argv[3]) await t.screenshot({ path: process.argv[3], timeout: 90000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await t.waitForTimeout(800); const z = await pos();
  ok('touch stick moves the player', Math.hypot(z[0] - a[0], z[2] - a[2]) > 1, `${a} -> ${z}`); ok('touch buttons visible', (await t.isVisible('#t-jump')) && (await t.isVisible('#t-swap')) && (await t.isVisible('#t-hit')));
  await t.tap('#t-mood'); ok('mood menu opens', (await t.locator('#moods button').count()) === 8 && (await t.isVisible('#moods')));
  console.log((await t.textContent('#debug')).replace(/\n/g, ' | '));
  await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
