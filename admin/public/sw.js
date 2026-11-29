/* GET Hub Admin service worker: makes the console installable. Data is never cached.
 *
 * - Pages: network first, falling back to the last copy, then to /offline.
 * - Next.js build assets (/_next/static) are content-hashed: cache first.
 * - Icons and fonts: serve the cached copy and refresh it in the background.
 * - The API (/api/*) and anything cross-origin is never cached: it is personal and live.
 *
 * Bump VERSION to drop every old cache on the next visit.
 */
const VERSION = "v2";
const PAGES = `gethub-admin-pages-${VERSION}`;
const ASSETS = `gethub-admin-assets-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll(["/icons/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("gethub-admin-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function isAsset(url) {
  return (
    url.pathname.startsWith("/icons/") ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(PAGES).then((cache) => cache.put(request, copy).catch(() => {}));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || Response.error())
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.status === 200) {
              const copy = response.clone();
              caches.open(ASSETS).then((cache) => cache.put(request, copy).catch(() => {}));
            }
            return response;
          })
      )
    );
    return;
  }

  if (isAsset(url)) {
    const isRetry = url.searchParams.has("_r");
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const cached = isRetry ? undefined : await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            const ct = (response.headers.get("content-type") || "").toLowerCase();
            if (response.status === 200 && (response.type === "basic" || response.type === "cors") && !ct.includes("text/html")) {
              cache.put(request, response.clone()).catch(() => {});
            } else if (cached && response.status >= 500) {
              return cached;
            }
            return response;
          })
          .catch(() => cached || Response.error());
        if (cached) {
          event.waitUntil(network.then(() => undefined));
          return cached;
        }
        return network;
      })
    );
  }
});
