// Offline copy for the iPhone home screen app. files.json (written by the build) maps every file to its content hash,
// so an updated file is fetched again and an unchanged one never is.
const STORE = 'realm', BASE = new URL('./', self.location).href, LIST = `${BASE}files.json`;
let files;

const key = (path) => `${BASE}${path}?${files[path]}`;
const pathOf = (url) => url.slice(BASE.length).split(/[?#]/)[0];

async function known() {
  files ??= await caches.match(LIST).then((r) => r?.json());
  return files ?? {};
}

async function page() {
  const store = await caches.open(STORE);
  try {
    const [html, list] = await Promise.all([BASE, LIST].map((u) => fetch(u, { cache: 'no-cache' })));
    if (!html.ok || !list.ok) throw new Error('offline');
    await Promise.all([store.put(BASE, html.clone()), store.put(LIST, list.clone())]);
    files = await list.json();
    const live = new Set([BASE, LIST, ...Object.keys(files).map(key)]);
    for (const r of await store.keys()) if (!live.has(r.url)) await store.delete(r);
    return html;
  } catch {
    return (await store.match(BASE)) ?? Response.error();
  }
}

async function file(request) {
  const path = pathOf(request.url);
  if (!(path in (await known()))) return fetch(request);
  const store = await caches.open(STORE), hit = await store.match(key(path));
  if (hit) return hit;
  const r = await fetch(request.url, { cache: 'no-cache' });
  if (r.ok) await store.put(key(path), r.clone()).catch(() => undefined);
  return r;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(BASE)) return;
  e.respondWith(/^(index\.html)?$/.test(pathOf(e.request.url)) ? page() : file(e.request));
});
// what the page had loaded before this worker took over
self.addEventListener('message', (e) => e.waitUntil((async () => {
  if (!(await caches.match(LIST))) await page();
  for (const url of e.data) if (url.startsWith(BASE)) await file(new Request(url)).catch(() => undefined);
})()));
