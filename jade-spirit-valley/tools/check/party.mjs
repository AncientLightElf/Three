// usage: node tools/check/party.mjs <url> [screenshot prefix]   two players in two browsers: meet, see, hear, part; server/Code.gs in memory
import { createRequire } from 'node:module';
import { appsScript } from './apps-script.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
let bad = 0;
const ok = (n, c, info = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, info); };
const [, , url, shots] = process.argv, server = appsScript(), api = 'https://script.google.com/macros/s/test/exec';
// the fake microphone beeps; real addresses instead of mDNS names, which a container cannot resolve
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'];
const b = await chromium.launch({ args });
const player = async (name, char) => {
  const ctx = await b.newContext({ viewport: { width: 740, height: 360 }, permissions: ['microphone'] }), p = await ctx.newPage(), { token } = server.post({ do: 'register', uname: name, key: 'k'.repeat(43) });
  p.on('pageerror', (e) => ok(`no page error (${name})`, false, e.message)); p.on('console', (m) => { if (m.type() === 'warning' && /^(party|guest)/.test(m.text())) console.log(name, m.text()); });
  await ctx.route('**/account.json', (r) => r.fulfill({ json: { api, ice: [] } }));
  await ctx.route(api, (r) => r.fulfill({ json: server.post(r.request().postData()), headers: { 'access-control-allow-origin': '*' } }));
  await ctx.addInitScript((k) => localStorage.setItem('account', k), JSON.stringify({ token, name }));
  await p.goto(`${url}?test&q=low&char=${char}`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 70000 });
  await p.evaluate(() => { window.run = (s) => { for (let i = 0; i < s * 30; i++) window.game.step(1 / 30); }; });
  return p;
};
const [ann, ben, cat] = await Promise.all([player('Ann', 'elf'), player('Ben', 'inosuke'), player('Cat', 'elf')]);
const until = (p, f, arg, timeout = 20000) => p.waitForFunction(f, arg, { timeout, polling: 100 }).then(() => true, () => false);
const place = (p, dx) => p.evaluate((dx) => { const { player, hf, orbit } = window.game, [x, z] = hf.layout.medieval; player.place(x + dx, z + 60, 0); window.run(0.1); orbit.yaw = 0; }, dx);
await place(ann, 0); await place(ben, 4);

await ann.evaluate(() => window.game.company.toggle(true)); await ann.click('#party .create'); ok('a party has a code', await until(ann, () => /^[A-Z2-9]{6}$/.test(document.querySelector('#party .code').textContent)));
const code = await ann.textContent('#party .code');
await ben.evaluate(() => window.game.company.toggle(true)); await ben.fill('#party [name=code]', 'AAAAAA'); await ben.click('#party .join'); ok('an unknown code is refused', await until(ben, () => document.querySelector('#party [role=alert]').textContent === 'No party has that code.'));
await ben.fill('#party [name=code]', code.toLowerCase()); const t0 = Date.now(); await ben.click('#party .join');
const met = () => window.game.party.mates[0]?.connected && !!window.game.party.mates[0].pose;
ok('both are connected', (await until(ben, met, null, 30000)) && (await until(ann, met)), `${((Date.now() - t0) / 1000).toFixed(1)} s`);
await ann.evaluate(() => { window.run(0.2); window.game.render(); }); ok('the panel shows how far away', /Ben\d+ m away/.test(await ann.evaluate(() => document.querySelector('#party ul').textContent)), await ann.evaluate(() => document.querySelector('#party ul').textContent)); if (shots) await ann.screenshot({ path: `${shots}panel.png` });
for (const p of [ann, ben]) await p.evaluate(() => window.game.company.toggle(false));

const guest = () => { const g = [...window.game.guests.all.values()][0]; return g && { hero: g.body?.hero, x: g.p.x, move: g.body?.c.move, name: g.mate.name }; };
const seen = async (p) => { await p.evaluate(() => window.run(0.2)); await until(p, () => { window.run(0.1); return !!window.game.guests.all.values().next().value?.body; }); await p.evaluate(() => window.run(1)); return p.evaluate(guest); };
const [ga, gb] = await Promise.all([seen(ann), seen(ben)]), base = await ann.evaluate(() => window.game.hf.layout.medieval[0]);
ok('each sees the hero of the other in the right place', ga.hero === 'inosuke' && ga.name === 'Ben' && Math.abs(ga.x - base - 4) < 0.3 && gb.hero === 'elf' && Math.abs(gb.x - base) < 0.3, JSON.stringify([ga, gb]));
await ben.evaluate(() => { window.run(0.2); window.game.actors[1].attack(); window.run(0.3); });
ok('moves are seen', await until(ann, () => { window.run(0.05); return !!window.game.guests.all.values().next().value.body.c.move; }), JSON.stringify(await ann.evaluate(guest)));
await ann.evaluate(() => { window.run(0.3); window.game.render(); });
ok('the name stands above the head', await ann.evaluate(() => { const e = document.querySelector('#names span'); return e?.textContent === 'Ben' && !e.hidden; })); if (shots) await ann.screenshot({ path: `${shots}world.png` });

const hears = (p, want) => until(p, (want) => window.game.party.mates[0].speaking === want, want, 8000), sends = (p) => p.evaluate(() => window.game.party.mates[0].sending);
ok('silent until the microphone is on', !(await sends(ben)) && !(await ann.evaluate(() => window.game.party.mates[0].speaking)));
await ben.keyboard.press('v'); ok('nearby voice is heard at 4 m', await hears(ann, true));
await place(ben, 60); ok('and neither sent nor heard at 60 m', (await until(ben, () => !window.game.party.mates[0].sending)) && (await hears(ann, false)));
await ben.evaluate(() => window.game.party.speak('party')); ok('the whole party hears it at 60 m', await hears(ann, true));
await ann.evaluate(() => { window.game.party.mates[0].muted = true; }); ok('a member can be muted', await hears(ann, false)); await ann.evaluate(() => { window.game.party.mates[0].muted = false; });
await ben.keyboard.press('v'); ok('switching off releases the microphone', (await until(ben, () => window.game.party.mode === 'off' && !window.game.party.mates[0].sending)) && (await hears(ann, false)));
await place(ben, 20); await ben.evaluate(() => window.game.party.speak('near')); await ben.waitForTimeout(500); ok('heard again after coming back', await hears(ann, true));

await cat.evaluate((code) => window.game.party.join(code), code); const both = () => window.game.party.mates.length === 2 && window.game.party.mates.every((m) => m.connected && m.pose);
ok('a third member reaches both', (await Promise.all([ann, ben, cat].map((p) => until(p, both, null, 30000)))).every(Boolean)); await cat.evaluate(() => window.game.party.leave());
ok('and leaves the other two together', await until(ann, () => window.game.party.mates.length === 1 && window.game.party.mates[0].connected));
await ben.evaluate(() => window.game.party.leave());
ok('leaving removes the hero and frees the seat', (await until(ann, () => { window.run(0.05); return window.game.party.mates.length === 0 && window.game.guests.all.size === 0; })) && server.post({ do: 'party', token: (await ann.evaluate(() => JSON.parse(localStorage.getItem('account')).token)), tab: await ann.evaluate(() => window.game.party.tab), code, again: true }).members.length === 1);
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
