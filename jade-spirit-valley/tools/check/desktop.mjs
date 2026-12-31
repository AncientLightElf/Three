// usage: node tools/check/desktop.mjs <port> [screenshot.jpg]   the packaged app (Electron with --remote-debugging-port=<port>, or a WebView behind adb forward) must load and enter the world
// NO_GPU=1: on a machine without WebGL, settle for a page that opens and finds its files
const [port, shot] = process.argv.slice(2), t0 = Date.now(), wait = (s) => new Promise((r) => setTimeout(r, s * 1000)); let page;
while (!page && Date.now() - t0 < 60000) { page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => /^(app:|https:..appassets)/.test(x.url))).catch(() => undefined); if (!page) await wait(1); }
if (!page) { console.log('NO PAGE'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const cb = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) cb.get(m.id)?.(m.result); else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description); };
const cmd = (method, params = {}) => new Promise((r) => { cb.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), ev = async (expression) => (await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
await cmd('Runtime.enable'); let ok = false;
if (process.env.NO_GPU === '1' && !(await ev("!!document.createElement('canvas').getContext('webgl2')"))) {
  const title = await ev("document.querySelector('h1')?.textContent"), files = await ev("Promise.all(['assets/characters/elf.glb', 'assets/terrain/layout.json'].map((f) => fetch(f).then((r) => r.ok))).then((r) => r.every(Boolean))");
  console.log(`NOT RENDERED, this machine has no WebGL. Page: ${title}, files served: ${files}`); process.exit(title && files ? 0 : 1);
}
while (!(ok = await ev("!document.querySelector('#enter').hidden")) && Date.now() - t0 < 420000) await wait(2);
console.log('ready', ok, ((Date.now() - t0) / 1000).toFixed(0) + 's', await ev("document.querySelector('#status').textContent + ' | ' + navigator.userAgent.slice(-40) + ' | download buttons: ' + document.querySelectorAll('#downloads a').length + ' | ' + (() => { const g = document.createElement('canvas').getContext('webgl2'); return g && g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); })()"));
await ev("document.querySelector('#enter').click()"); await wait(8);
console.log('playing', await ev("document.body.className"), await ev("document.querySelector('#clock')?.textContent"));
if (shot) { const s = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); (await import('node:fs')).writeFileSync(shot, Buffer.from(s.data, 'base64')); }
process.exit(ok ? 0 : 1);
