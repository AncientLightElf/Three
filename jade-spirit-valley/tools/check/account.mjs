// usage: node tools/check/account.mjs <url>   sign in, play, leave and come back, against server/Code.gs in memory; Google's button is replaced
import { createRequire } from 'node:module';
import { appsScript, CLIENT, idToken } from './apps-script.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
let bad = 0;
const ok = (n, c, info = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, info); };
const url = process.argv[2], server = appsScript(), b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), ctx = await b.newContext({ viewport: { width: 480, height: 270 } }), p = await ctx.newPage(), api = 'https://script.google.com/macros/s/test/exec';
p.on('pageerror', (e) => ok('no page error', false, e.message));
let up = true;
await ctx.route('**/account.json', (r) => r.fulfill({ json: { clientId: CLIENT, api } }));
await ctx.route(api, (r) => (up ? r.fulfill({ json: server.post(r.request().postData()), headers: { 'access-control-allow-origin': '*' } }) : r.abort()));
await ctx.route('https://accounts.google.com/gsi/client', async (r) => {
  const nonce = new URL(p.url()).searchParams.get('challenge');
  await r.fulfill({ contentType: 'text/javascript', body: `let o; window.google = { accounts: { id: { initialize: (x) => (o = x), renderButton: (el) => { const b = document.createElement('button'); b.id = 'fake'; b.textContent = 'Sign in'; b.onclick = () => o.callback({ credential: ${JSON.stringify(idToken({ sub: '42', email: 'a@example.com', name: 'Lin', nonce }))} }); el.append(b); } } } };` });
});
const ready = () => p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 }), cell = (n) => server.rows[1]?.[server.rows[0].indexOf(n)];
await p.goto(`${url}?test&q=low`); await ready();
ok('sign-in is offered', (await p.evaluate(() => document.querySelector('#account button').textContent)) === 'Sign in with Google' && !(await p.evaluate(() => document.querySelector('#account').hidden)));
await p.evaluate(() => document.querySelector('#account button').click()); await p.waitForURL('**/login.html**'); await p.click('#fake'); await p.waitForURL((u) => !u.pathname.endsWith('login.html')); await ready();
ok('signed in after the login page', (await p.evaluate(() => document.querySelector('#account span').textContent)) === 'Signed in as Lin' && !(await p.evaluate(() => location.hash)));
const leave = () => p.evaluate(async () => { const g = window.game; for (let i = 0; i < 30; i++) g.step(1 / 60); g.render(); await g.account.save(g.snapshot()); return g.player.p.toArray(); });
await p.evaluate(() => { const g = window.game, [x, z] = g.hf.layout.medieval; g.player.place(x, z + 60); g.items.add('pill', 5); }); const at = await leave();
ok('progress is in the sheet', Math.abs(parseFloat(cell('MapLocations')) - at[0]) < 0.1 && JSON.parse(cell('Items')).pill === 7 && cell('UnlockMap').includes('Aldermoor') && cell('LockMap').includes('Fire Mountain'), `${cell('UnlockMap')} / ${cell('LockMap')}`);
// offline from here: kept in the browser, sent on the next visit; equipment granted by the owner arrives with it
up = false; await p.evaluate(() => { const g = window.game; g.player.place(g.player.p.x + 6, g.player.p.z); g.items.take('pill'); }); const far = await leave();
up = true; server.rows[1][server.rows[0].indexOf('PayEquipt')] = 'Jade Sword'; await p.reload(); await ready();
const back = await p.evaluate(() => { const g = window.game; return { p: g.player.p.toArray(), pill: g.items.of('pill'), equip: document.querySelector('#bag .equip').textContent, stats: document.querySelector('#bag .stats').textContent, known: g.hud.unlocked.has('Aldermoor') }; });
ok('comes back to the last position with the same items', Math.hypot(back.p[0] - far[0], back.p[2] - far[2]) < 0.2 && back.pill === 6 && back.known, JSON.stringify(back)); ok('offline progress reached the sheet', Math.abs(parseFloat(cell('MapLocations')) - far[0]) < 0.1); ok('bought equipment and stats are shown', back.equip === 'Equipment: Jade Sword' && /Lin.*Mortal.*LV 1.*HP 100/.test(back.stats));
await p.evaluate(() => document.querySelector('#account button').click());
ok('signing out clears the device', await p.evaluate(() => !localStorage.getItem('account') && window.game.items.of('pill') === 2 && document.querySelector('#account span').textContent === ''));
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
