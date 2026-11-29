/* GET Hub service worker: makes the site installable and keeps it usable on flaky 3G.
 *
 * - Pages: network first, falling back to the last copy, then to /offline.
 * - Next.js build assets (/_next/static) are content-hashed: cache first.
 * - Icons, diagrams and images: serve the cached copy and refresh it in the background.
 * - The API (/api/*) and anything cross-origin is never cached: it is personal and live.
 *
 * Bump VERSION to drop every old cache on the next visit.
 */
const VERSION = "v2";
const PAGES = `gethub-pages-${VERSION}`;
const ASSETS = `gethub-assets-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("gethub-") && k !== PAGES && k !== ASSETS).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function isAsset(url) {
  return (
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/diagrams/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/uploads/") ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

function isCacheableAssetResponse(response) {
  if (!response || response.status !== 200) return false;
  if (response.type !== "basic" && response.type !== "cors") return false;
  const ct = (response.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) return false;
  return true;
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
        .catch(async () => (await caches.match(request)) || (await caches.match(OFFLINE_URL)) || Response.error())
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
    // Bypass cache on explicit retry requests (?_r=...) so a failed/stale asset can recover.
    const isRetry = url.searchParams.has("_r");
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const cached = isRetry ? undefined : await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (isCacheableAssetResponse(response)) {
              const copy = response.clone();
              cache.put(request, copy).catch(() => {});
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
