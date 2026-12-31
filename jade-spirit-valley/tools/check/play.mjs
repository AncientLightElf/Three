// usage: node tools/check/play.mjs <url> [touch screenshot]   PART=world|moves|touch runs one part   movement, collision and UI checks driven through the real input layer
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
  const url = process.argv[2], b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), wanted = (n) => (process.env.PART ?? n) === n;
  const open = async () => {
    const p = await b.newPage({ viewport: { width: 480, height: 270 } });
    p.on('pageerror', (e) => ok('no page error', false, e.message));
    p.on('console', (m) => { if (m.type() === 'error') ok('no console error', false, m.text().slice(0, 300)); });
    await p.goto(`${url}?test&q=low`); await ready(p); return p;
  };
  if (wanted('world')) {
  const p = await open();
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
  await p.close();
  }
  if (wanted('moves')) {
  const p = await open(), L = await p.evaluate(() => window.game.hf.layout), town = L.medieval; let r;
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
  // every strike, art and emote of every hero shows effects
  const showy = await p.evaluate(() => {
    const g = window.game, key = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code })); dispatchEvent(new KeyboardEvent('keyup', { code })); }, out = {}, [x, z] = g.hf.layout.medieval;
    for (let hero = 0; hero < g.actors.length; hero++) {
      const { kit } = g.actors[hero], c = g.heroes[hero], did = {}; g.bind(hero); g.step(1 / 60);
      const mark = g.spells.mark, burst = g.spells.burst; let n = 0; g.spells.mark = (...a) => { n++; mark.apply(g.spells, a); }; g.spells.burst = (...a) => { n++; burst.apply(g.spells, a); };
      const settle = () => { c.stop(); g.player.place(x, z + 60); for (let i = 0; i < 40; i++) g.step(1 / 60); n = 0; }, play = (code, clip) => { settle(); key(code); g.step(1 / 60); const right = c.move === clip; for (let i = 0; i < 90; i++) g.step(1 / 60); did[clip] = right && n > 0; };
      settle(); for (const s of kit.combo) { n = 0; key('KeyJ'); for (let i = 0; i < 60 && c.move !== s.clip; i++) g.step(1 / 60); const right = c.move === s.clip; for (let i = 0; i < 28; i++) g.step(1 / 60); did[s.clip] = right && n > 0; }
      kit.arts.forEach((a, i) => play(['KeyF', 'KeyH', 'KeyY', 'KeyU'][i], a.clip)); kit.emotes.forEach((e, i) => play(`Digit${i + 1}`, e.clip)); play('Space', undefined); did.jump = did.undefined; delete did.undefined;
      settle(); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); for (let i = 0; i < 90; i++) g.step(1 / 60); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })); did.steps = n > 0;
      g.spells.mark = mark; g.spells.burst = burst; out[kit.id] = did;
    }
    g.bind(0); g.step(1 / 60); return out;
  });
  for (const [h, did] of Object.entries(showy)) ok(`${h}: every move has effects`, Object.keys(did).length > 9 && Object.values(did).every(Boolean), Object.entries(did).filter(([, v]) => !v).map(([n]) => n).join() || Object.keys(did).join());
  // the last kick of the phoenix goes on for as long as the attack is held, and hair and cloth follow without stretching
  const kicks = await p.evaluate(() => {
    const g = window.game, key = (t) => dispatchEvent(new KeyboardEvent(t, { code: 'KeyJ' })), [x, z] = g.hf.layout.medieval, c = g.heroes[2]; g.bind(2); g.player.place(x, z + 60); c.stop(); for (let i = 0; i < 40; i++) g.step(1 / 60);
    for (let n = 0; n < 5; n++) { key('keydown'); key('keyup'); for (let i = 0; i < 90 && c.move !== `hit${n + 1}`; i++) g.step(1 / 60); }
    let flips = 0, held = 0; key('keydown'); for (let i = 0; i < 480; i++) { const t = c.moveTime; g.step(1 / 60); if (c.move === 'hit5') held++; if (c.moveTime < t) flips++; } key('keyup'); for (let i = 0; i < 240; i++) g.step(1 / 60);
    const ended = !c.move, tips = []; c.root.updateMatrixWorld(true); c.root.traverse((o) => { if (/^bone_\w+Tip$/.test(o.name)) tips.push(o); }); const v = tips.map((o) => o.getWorldPosition(g.player.p.clone())), far = Math.max(...v.map((q) => q.distanceTo(g.player.p)));
    key('keydown'); key('keyup'); g.step(1 / 60); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyU' })); for (let i = 0; i < 60; i++) g.step(1 / 60); const film = !!g.orbit.film; for (let i = 0; i < 260; i++) g.step(1 / 60);
    const out = { flips, held, ended, far, sane: v.every((q) => Number.isFinite(q.x) && q.y > g.player.p.y - 0.1), film, back: !g.orbit.film }; g.bind(0); g.step(1 / 60); return out;
  });
  ok('Unlimited Kick goes on while the attack is held', kicks.held === 480 && kicks.flips >= 3 && kicks.ended, JSON.stringify(kicks)); ok('hair and cloth hang from the body', kicks.sane && kicks.far < 2.4); ok('an art is filmed and gives the camera back', kicks.film && kicks.back);
  // one account, one hero
  const swap = await p.evaluate(() => {
    const g = window.game, q = (s) => document.querySelector(s), look = (id) => q(`[data-hero=${id}]`).click(), out = [], kept = g.journey.all; g.home(); q('#enter').hidden = false; g.journey.account({ title: 'Mortal', lv: 1, exp: 0, gold: 99999, point: 0 });
    look('inosuke'); out.push(q('#enter').disabled, g.snapshot().hero === 'elf'); g.journey.account({ title: 'Mortal', lv: 1, exp: 0, gold: 100005, point: 0 }); out.push(!q('#enter').disabled);
    q('#enter').click(); out.push(q('#change').open); q('#change .no').click(); out.push(!q('#change').open, g.snapshot().hero === 'elf', g.journey.stats.gold === 100005 + g.journey.all.gold);
    const had = g.journey.stats.gold; q('#enter').click(); q('#change .yes').click(); out.push(g.snapshot().hero === 'inosuke', g.journey.stats.gold === had - 100000, g.account.hero === 'inosuke', q('#enter').textContent.includes('Start'));
    g.bind(0); g.journey.account(); g.journey.restore(kept); g.lobby.show(false); g.input.enabled = true; return out;
  });
  ok('another hero costs 100,000 gold, after a question', swap.every(Boolean), swap.join());
  // bag and items
  await p.setViewportSize({ width: 740, height: 360 }); await p.keyboard.press('KeyB'); ok('B opens the bag and pauses the hero', (await p.isVisible('#bag section')) && !(await p.evaluate(() => window.game.input.enabled)));
  await p.click('#bag [data-tab=Armor]'); ok('armor has its own slots', await p.isVisible('#bag .wear [title="Weapon: empty"]'));
  await p.click('#hotbar .cell:nth-child(3)'); ok('a quick slot picks its item in the open bag', (await p.textContent('#bag .card b')) === (await p.getAttribute('#hotbar .cell:nth-child(3)', 'title')) && (await p.isVisible('#bag section')));
  await p.click('#bag .slots button:nth-child(2)'); await p.click('#bag .use'); const bag = await p.evaluate(() => ({ on: window.game.input.enabled, pill: window.game.items.of('pill') })); ok('using an item closes the bag', bag.on && bag.pill === 1 && !(await p.isVisible('#bag section')), JSON.stringify(bag));
  r = await run(p, ['KeyW', 'ShiftLeft'], 2, { p: [town[0], town[1] + 60], yaw: 0 }); ok('swift pill makes the hero faster', r.d > 17, r.d.toFixed(1));
  const got = await p.evaluate(() => { const g = window.game, sum = () => ['blossom', 'pill', 'feather', 'firework', 'scroll'].reduce((n, i) => n + g.items.of(i), 0), b = g.blossoms.spots[0], n = sum(); g.player.place(b.p.x, b.p.z); for (let i = 0; i < 30; i++) g.step(1 / 60); return [sum() - n, g.blossoms.spots.length, b.back > 0]; }); ok('blossoms can be gathered once', got[0] === 1 && got[1] > 40 && got[2], got.join());
  await p.setViewportSize({ width: 480, height: 270 });
  // quests and shop
  const press = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(250); }, gold = () => p.evaluate(() => window.game.journey.stats.gold), j = { gold: await gold() }, claim = '[data-quest=drill] button';
  await p.evaluate(() => window.game.journey.did('strike', 15)); j.badge = await p.textContent('#quest-open b'); await press('KeyQ'); j.paused = await p.evaluate(() => !window.game.input.enabled);
  await p.click(claim); j.paid = (await gold()) - j.gold; j.title = (await p.textContent('#bag .stats')).includes('Disciple'); j.again = await p.isVisible(claim); await press('KeyQ'); j.closed = await p.evaluate(() => window.game.input.enabled);
  await press('KeyO'); const pills = () => p.evaluate(() => window.game.items.of('pill')), n0 = await pills(); await p.click('[data-good=pill] button'); j.bought = (await pills()) - n0; j.dear = await p.isDisabled('[data-good=wolf] button'); await press('KeyO'); await press('KeyK'); j.info = await p.textContent('#menu h2'); await press('KeyK');
  ok('a quest pays once', Number(j.badge) >= 1 && j.paused && j.paid === 40 && j.title && !j.again && j.closed, JSON.stringify(j)); ok('the shop sells what one can afford', j.bought === 1 && j.dear && j.info === 'Info', JSON.stringify(j));
  // mounts and pet
  const tap = (code) => p.evaluate((code) => { dispatchEvent(new KeyboardEvent('keydown', { code })); window.game.step(1 / 60); }, code), dry = [town[0], town[1] + 60], lake = [L.lakes[0][0] - 60, L.lakes[0][1] + 20], pace = {};
  await p.evaluate(() => { for (const b of window.game.buffs) b.left = 0; window.game.step(1 / 60); });
  pace.run = (await run(p, ['KeyW', 'ShiftLeft'], 3, { p: dry, yaw: 0 })).d; pace.swim = (await run(p, ['KeyW', 'ShiftLeft'], 3, { p: [...lake, 0, await p.evaluate(([x, z]) => window.game.hf.water(x, z) - 1.4, lake)], yaw: 0 })).d;
  await tap('KeyR'); pace.horse = (await run(p, ['KeyW', 'ShiftLeft'], 3, { p: dry, yaw: 0 })).d;
  await p.evaluate(([x, z]) => { const g = window.game; g.player.place(x, z, 0, g.hf.water(x, z) - 2); for (let i = 0; i < 90; i++) g.step(1 / 60); }, lake); await p.waitForTimeout(1500);
  r = await run(p, ['KeyW', 'ShiftLeft'], 3); pace.monitor = r.d; ok('in the water another mount takes over', await p.evaluate(() => window.game.player.mount.where === 'water' && !window.game.player.motion.swimming && window.game.heroes.some((h) => h.root.parent && h.sit)));
  await tap('KeyX'); r = await run(p, ['KeyW', 'ShiftLeft'], 3); pace.sword = r.d; const over = await p.evaluate(() => { const g = window.game, { x, y, z } = g.player.p; return y - Math.max(g.hf.water(x, z), g.hf.height(x, z)); }); ok('the sword glides over water', over > 0.5 && over < 2, over.toFixed(2));
  ok('every mount beats walking, running and swimming', pace.horse > pace.run * 1.4 && pace.monitor > pace.swim * 2.5 && pace.sword > pace.horse, JSON.stringify(pace, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v)));
  await tap('KeyJ'); const hit = await p.evaluate(() => ({ on: !!window.game.player.mount, move: window.game.heroes.find((h) => h.root.parent).move })); ok('one can strike from a mount', hit.on && !!hit.move, JSON.stringify(hit)); await tap('KeyX'); ok('and step off', await p.evaluate(() => !window.game.player.mount));
  // wood, stone and crafting
  const dig = (kind) => p.evaluate((kind) => { const g = window.game, s = g.hf.layout.spawn, far = (o) => Math.hypot(o.x - s[0], o.z - s[1]), o = [...g.colliders.rounds.values()].flat().filter((o) => o.of === kind && o.r < 2 && g.hf.water(o.x, o.z) < -99).sort((a, b) => far(a) - far(b))[0], n0 = g.items.of(kind === 'tree' ? 'wood' : 'stone');
    g.orbit.yaw = 0; for (let k = 0; k < 7; k++) { g.player.place(o.x, o.z + o.r + 0.75, Math.PI); /* strikes push ahead, past a small rock */ document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', bubbles: true })); for (let i = 0; i < 120; i++) g.step(1 / 60); } return g.items.of(kind === 'tree' ? 'wood' : 'stone') - n0; }, kind);
  const cut = { tree: await dig('tree'), rock: await dig('rock') }; ok('a tree and a rock give five times, then rest', cut.tree === 5 && cut.rock === 5, JSON.stringify(cut));
  await p.setViewportSize({ width: 740, height: 360 }); await p.evaluate(() => { for (const m of ['wood', 'stone', 'fiber']) window.game.items.add(m, 9); }); await press('KeyZ');
  const had = await p.evaluate(() => window.game.items.of('stone')); await p.click('[data-recipe=stone-axe]'); await p.click('#craft .make'); ok('an axe is made out of stone and wood', await p.evaluate((had) => window.game.shop.tiers.axe === 1 && window.game.items.of('stone') === had - 4 && !window.game.input.enabled && !document.querySelector('#craft .make'), had));
  await p.click('[data-station=smithy]'); ok('the smithy has to be built first', (await p.textContent('#craft .detail')).includes('Build a smithy')); await press('KeyZ'); ok('crafting closes again', await p.evaluate(() => window.game.input.enabled && !window.game.craft.open)); await p.setViewportSize({ width: 480, height: 270 });
  // portal
  const free = () => p.waitForFunction(() => !document.pointerLockElement, null, { timeout: 8000 }); // the mouse belongs to the menu again
  const po = L.portals[0]; r = await run(p, ['KeyW'], 2.4, { p: [po[1], po[3] + 3.6], yaw: 0 }); ok('portal opens menu', await p.evaluate(() => window.game.hud.menuOpen), r.to.map((x) => x.toFixed(1)).join());
  const here = await p.evaluate(() => window.game.player.p.x); await free(); await p.click('#portal li:nth-child(2) button'); await p.waitForFunction((x) => Math.abs(window.game.player.p.x - x) > 9, here, { timeout: 15000 }).catch(() => undefined); await p.waitForTimeout(500);
  const at = await p.evaluate(() => window.game.player.p.toArray()); ok('portal teleports', Math.hypot(at[0] - L.portals[2][1], at[2] - L.portals[2][3]) < 7, at.map((x) => x.toFixed(0)).join());
  // Qingyun Peak
  await p.evaluate(() => window.game.teleport(window.game.hf.layout.portals.findIndex(([n]) => n === 'Qingyun Peak'))); await p.waitForTimeout(900);
  const qy = L.portals.find(([n]) => n === 'Qingyun Peak'), top = qy[2], th = Math.PI + 0.477, w = (x, z) => [-222 + x * Math.cos(th) + z * Math.sin(th), -736 - x * Math.sin(th) + z * Math.cos(th)], face = (x, z) => { const [a, c] = w(x, z), [o, q] = w(0, 0); return Math.atan2(o - a, q - c); };
  r = await run(p, [], 1); ok('arrives on Qingyun Peak', r.m.grounded && Math.abs(r.to[1] - top) < 1.5, r.to.map((x) => x.toFixed(1)).join());
  for (const [n, x, z] of [['left', -1, 0], ['right', 1, 0], ['front', 0.3, -1]]) { r = await run(p, ['KeyW', 'ShiftLeft', 'Space'], 5, { p: [...w(x * 34, z * 20 - 2), 0, top + 3], yaw: face(x, z) }); ok(`peak rim holds the player: ${n}`, r.to[1] > top - 3, r.to[1].toFixed(1)); }
  r = await run(p, [], 1.5, { p: [...w(6, 5), 0, top + 1], yaw: 0 }); ok('garden pond has a bed', r.to[1] > top - 2 && r.to[1] < top - 0.6, (r.to[1] - top).toFixed(2));
  r = await run(p, ['KeyW'], 8, { p: [...w(1.5, -15), 0, top + 0.6], yaw: face(1, 0) }); ok('arch bridge can be crossed', r.top > top + 1.7 && r.d > 14, `${(r.top - top).toFixed(2)} ${r.d.toFixed(1)}`);
  r = await run(p, [], 1, { p: [...w(24.5, -12.8), 0, top + 5.4], yaw: 0 }); ok('peak pavilion floor', r.m.grounded && r.to[1] > top + 4, (r.to[1] - top).toFixed(2));
  await p.keyboard.press('KeyM'); ok('M opens map', await p.isVisible('#world canvas')); await free(); 
  const box = await p.locator('#world canvas').boundingBox(), size = L.size, px = (v) => ((v + size / 2) / size) * box.width; await p.mouse.click(box.x + px(L.medieval[0]), box.y + px(L.medieval[1])); await p.keyboard.press('KeyM');
  ok('M closes the map', !(await p.isVisible('#world canvas')) && (await p.evaluate(() => window.game.input.enabled)));
  const lead = await p.evaluate(() => { const g = window.game, [x, z] = g.hf.layout.medieval, turn = []; g.player.place(x, z + 200); for (const yaw of [0, Math.PI / 2]) { g.orbit.yaw = yaw; g.step(1 / 60); g.orbit.yaw = yaw; g.render(); turn.push(Math.atan2(Math.sin(parseFloat(document.querySelector('#guide svg').style.rotate)), Math.cos(parseFloat(document.querySelector('#guide svg').style.rotate)))); } return [document.querySelector('#guide').innerText.replace(/\s+/g, ' '), ...turn]; });
  ok('waypoint arrow points north when facing north, right when facing west', lead[0].startsWith('Aldermoor') && Math.abs(lead[1]) < 0.2 && Math.abs(lead[2] - Math.PI / 2) < 0.2, lead.join());
  await p.close();
  }
  if (wanted('touch')) {
  // real start flow, touch
  const ctx = await b.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true }), t = await ctx.newPage(); t.on('pageerror', (e) => ok('no touch page error', false, e.message));
  await t.goto(`${url}?debug&q=low`); await t.waitForSelector('#enter:not([hidden])', { timeout: 90000 }); await t.waitForTimeout(800);
  await t.tap('[data-hero=inosuke]'); ok('a hero can be picked in the lobby', (await t.getAttribute('[data-hero=inosuke]', 'aria-pressed')) === 'true' && !(await t.isVisible('#hotbar'))); await t.tap('[data-hero=phoenix]'); await t.tap('#enter'); ok('starting leaves the lobby', (await t.isVisible('#hotbar')) && !(await t.isVisible('#lobby'))); await t.waitForTimeout(1500);
  const pos = async () => (await t.textContent('#debug')).split('\n')[2].split(' ').map(Number), a = await pos();
  const cdp = await ctx.newCDPSession(t); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 130, y: 250 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 130, y: 195 }] }); for (let i = 0, q = a; i < 16 && Math.hypot(q[0] - a[0], q[2] - a[2]) <= 1.2; i++) { await t.waitForTimeout(700); q = await pos(); }
  if (process.argv[3]) await t.screenshot({ path: process.argv[3], timeout: 90000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await t.waitForTimeout(800); const z = await pos();
  await t.evaluate(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 2000); }); // leave time for taps between slow software-rendered frames
  ok('touch stick moves the player', Math.hypot(z[0] - a[0], z[2] - a[2]) > 1, `${a} -> ${z}`); ok('touch buttons visible', (await t.isVisible('#t-jump')) && (await t.isVisible('#skills [data-art="3"]')) && (await t.isVisible('#t-hit')) && (await t.isVisible('#bag-open')));
  const [hit, jump] = await t.evaluate(() => ['#t-hit', '#t-jump'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON())); ok('jump sits above a bigger attack button', jump.y + jump.height < hit.y && jump.width < hit.width);
  ok('the first choice is kept', await t.evaluate(() => localStorage.getItem('hero ') === 'phoenix'));
  await t.tap('#t-mood'); ok('emote menu opens with the moves of this hero', (await t.textContent('#moods')).startsWith('Dance') && (await t.isVisible('#moods')));
  const over = await t.evaluate(() => { const all = ['#corner', '#stats', '#tools', '#vitals', '#craft-open', '#settings-open', '#side', '#hotbar', '#t-run', '#t-mount', '#t-fly', '#t-pet', '#t-hit', '#t-jump', '#t-art', ...[1, 2, 3].map((i) => `#skills [data-art="${i}"]`)].map((s) => [s, document.querySelector(s).getBoundingClientRect()]), hits = []; for (const [i, [a, p]] of all.entries()) { if (p.left < 0 || p.top < 0 || p.right > innerWidth || p.bottom > innerHeight) hits.push(`${a} outside`); for (const [b, q] of all.slice(i + 1)) if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) hits.push(`${a} on ${b}`); } return hits; });
  ok('nothing on the screen overlaps', !over.length, over.join());
  await t.tap('#t-mood'); const quick = await t.textContent('#hotbar .cell'); await t.tap('#hotbar .cell'); await t.waitForTimeout(500); ok('a tap on a quick slot uses the item', Number(await t.textContent('#hotbar .cell')) === Number(quick) - 1, quick);
  await t.tap('#t-run'); ok('the run button stays on', (await t.getAttribute('#t-run', 'aria-pressed')) === 'true'); await t.tap('#shop-open'); ok('the shop opens above everything', await t.evaluate(() => { const b = document.querySelector('#hotbar').getBoundingClientRect(); return !!document.elementFromPoint(b.x + 20, b.y + 10).closest('#menu'); })); await t.tap('#menu .close');
  await t.tap('#craft-open'); ok('hammer and screwdriver open crafting', await t.isVisible('#craft [data-recipe=stone-axe]')); await t.tap('#craft .close');
  await t.tap('#settings-open'); await t.tap('#sound'); ok('settings turn the sound off', (await t.textContent('#sound')) === 'Off'); await t.tap('#settings form button');
  await t.tap('#home'); ok('the house leads back to the lobby', (await t.isVisible('#enter')) && !(await t.isVisible('#hotbar')));
  console.log((await t.textContent('#debug')).replace(/\n/g, ' | '));
  }
  await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
