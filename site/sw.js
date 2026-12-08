/* JoinKit service worker v1.0 - app shell network-first (3.5 s timeout) with cache fallback; vendor cache-first; API never touched. */
const VERSION = "joinkit-shivtrix-v1-1";
const SHELL = ["./", "./index.html", "./admin.html", "./staff.html", "./superadmin.html", "./scan.html", "./styles.css", "./config.js", "./ui.js", "./qr-engine.js", "./sync-manager.js",
  "./home.js", "./admin.js", "./admin-core.js", "./admin-assets.js", "./admin-people.js", "./admin-flow.js", "./admin-misc.js", "./staff.js", "./superadmin.js", "./scan.js", "./manifest.json", "./icons/logo-64.png", "./icons/icon-192.png", "./icons/icon-512.png"];
const STATIC = ["./vendor/html5-qrcode.min.js"];
const KNOWN = new Set([...SHELL, ...STATIC].map((p) => new URL(p, self.location).pathname));
self.addEventListener("install", (e) => { e.waitUntil((async () => { const c = await caches.open(VERSION); await Promise.all([...SHELL, ...STATIC].map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {}))); })()); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k); await self.clients.claim(); })()); });
function networkFirst(req, ms) {
  return new Promise((resolve) => {
    let done = false; const fin = (r) => { if (!done) { done = true; resolve(r); } };
    const fb = () => caches.match(req, { ignoreSearch: true });
    const t = setTimeout(async () => { const hit = await fb(); if (hit) fin(hit); }, ms);
    fetch(req).then((res) => { clearTimeout(t); if (res && res.ok && KNOWN.has(new URL(req.url).pathname)) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)).catch(() => {}); } fin(res); })
      .catch(async () => { clearTimeout(t); fin((await fb()) || new Response("Offline", { status: 503 })); });
  });
}
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url); if (u.origin !== self.location.origin || r.headers.has("range")) return;
  if (/\/vendor\//.test(u.pathname)) { e.respondWith(caches.match(r, { ignoreSearch: true }).then((h) => h || fetch(r))); return; }
  if (r.mode === "navigate" || KNOWN.has(u.pathname)) e.respondWith(networkFirst(r, 3500));
});
