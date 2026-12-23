/* Service Worker — Gros Grains & Épices (PWA + consultation hors ligne des commandes et fiches tiers) */
const SW_VERSION = "gge-sw-v3";
const SHELL_CACHE = "gge-shell-v3";
const RUNTIME_CACHE = "gge-runtime-v3";
const DATA_CACHE = "gge-offline-data-v3";
const OFFLINE_ARCHIVE_URL = "/__offline/orders-tiers.json";
const OFFLINE_DB_NAME = "gge_offline_archive";
const OFFLINE_DB_STORE = "snapshots";

const CORE_PRECACHE = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
];

function openArchiveDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_DB_STORE)) {
        db.createObjectStore(OFFLINE_DB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutArchive(payload) {
  try {
    const db = await openArchiveDb();
    if (!db) return false;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_DB_STORE, "readwrite");
      tx.objectStore(OFFLINE_DB_STORE).put({
        id: "orders-tiers",
        updatedAt: payload && payload.updatedAt ? payload.updatedAt : Date.now(),
        payload
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch (_) {
    return false;
  }
}

async function idbGetArchive() {
  try {
    const db = await openArchiveDb();
    if (!db) return null;
    const row = await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_DB_STORE, "readonly");
      const req = tx.objectStore(OFFLINE_DB_STORE).get("orders-tiers");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return row ? row.payload : null;
  } catch (_) {
    return null;
  }
}

async function precacheAppAssets() {
  const cache = await caches.open(SHELL_CACHE);
  const urls = new Set(CORE_PRECACHE);
  try {
    const res = await fetch("/sw-precache.json", { cache: "no-store" });
    const ct = (res && res.headers && res.headers.get("content-type")) || "";
    if (res && res.ok && ct.includes("application/json")) {
      const list = await res.json();
      if (Array.isArray(list)) {
        list.forEach((u) => {
          if (typeof u === "string" && u.startsWith("/")) urls.add(u);
        });
      }
    }
  } catch (_) {}

  await Promise.all(
    Array.from(urls).map(async (url) => {
      try {
        const req = new Request(url, { cache: "reload" });
        const resp = await fetch(req);
        if (resp && resp.ok) {
          await cache.put(url, resp.clone());
        }
      } catch (_) {}
    })
  );
  return urls.size;
}

async function storeOfflineArchive(archiveObj) {
  const payload = Object.assign(
    { version: SW_VERSION, updatedAt: Date.now() },
    archiveObj || {}
  );
  const json = JSON.stringify(payload);
  const cache = await caches.open(DATA_CACHE);
  await cache.put(
    OFFLINE_ARCHIVE_URL,
    new Response(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Offline-Archive-At": String(payload.updatedAt)
      }
    })
  );
  await idbPutArchive(payload);
  return {
    ok: true,
    updatedAt: payload.updatedAt,
    orders: Array.isArray(payload.orders) ? payload.orders.length : 0,
    deliv: Array.isArray(payload.deliv) ? payload.deliv.length : 0,
    clients: Array.isArray(payload.clients) ? payload.clients.length : 0,
    sup: Array.isArray(payload.sup) ? payload.sup.length : 0
  };
}

async function readOfflineArchiveResponse() {
  const cache = await caches.open(DATA_CACHE);
  const cached = await cache.match(OFFLINE_ARCHIVE_URL);
  if (cached) return cached;
  const fromIdb = await idbGetArchive();
  if (fromIdb) {
    return new Response(JSON.stringify(fromIdb), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
  return new Response(
    JSON.stringify({ version: SW_VERSION, updatedAt: 0, empty: true }),
    { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    precacheAppAssets()
      .catch(() => 0)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, RUNTIME_CACHE, DATA_CACHE]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((k) => (keep.has(k) ? Promise.resolve() : caches.delete(k)))
      );
      if (self.registration && self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (_) {}
      }
      await self.clients.claim();
    })()
  );
});

async function broadcastToClients(message) {
  try {
    const clientsList = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });
    clientsList.forEach((client) => {
      try {
        client.postMessage(message);
      } catch (_) {}
    });
  } catch (_) {}
}

self.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;
  const replyPort = event.ports && event.ports[0];

  if (msg.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (msg.type === "SYNC_OFFLINE_ARCHIVE") {
    event.waitUntil(
      storeOfflineArchive(msg.payload).then(async (stats) => {
        if (replyPort) replyPort.postMessage(stats);
        await broadcastToClients({ type: "ARCHIVE_SYNCED", stats });
      })
    );
    return;
  }

  if (msg.type === "REFRESH_PRECACHE") {
    event.waitUntil(
      precacheAppAssets().then(async (count) => {
        if (replyPort) replyPort.postMessage({ ok: true, count });
        await broadcastToClients({ type: "PRECACHE_REFRESHED", count });
      })
    );
    return;
  }

  if (msg.type === "GET_CACHE_STATS") {
    event.waitUntil(
      (async () => {
        const sc = await caches.open(SHELL_CACHE);
        const rc = await caches.open(RUNTIME_CACHE);
        const dc = await caches.open(DATA_CACHE);
        const sk = await sc.keys();
        const rk = await rc.keys();
        const arch = await dc.match(OFFLINE_ARCHIVE_URL);
        let archiveMeta = null;
        if (arch) {
          try {
            const d = await arch.clone().json();
            archiveMeta = {
              updatedAt: d.updatedAt || 0,
              orders: Array.isArray(d.orders) ? d.orders.length : 0,
              deliv: Array.isArray(d.deliv) ? d.deliv.length : 0,
              clients: Array.isArray(d.clients) ? d.clients.length : 0,
              sup: Array.isArray(d.sup) ? d.sup.length : 0
            };
          } catch (_) {}
        }
        if (replyPort) {
          replyPort.postMessage({
            version: SW_VERSION,
            shellCache: SHELL_CACHE,
            runtimeCache: RUNTIME_CACHE,
            shellAssets: sk.length,
            runtimeAssets: rk.length,
            archiveMeta
          });
        }
      })()
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (url.origin === self.location.origin && url.pathname === OFFLINE_ARCHIVE_URL) {
    if (req.method === "POST" || req.method === "PUT") {
      event.respondWith(
        req
          .clone()
          .json()
          .then((body) => storeOfflineArchive(body))
          .then((stats) =>
            new Response(JSON.stringify(stats), {
              status: 200,
              headers: { "Content-Type": "application/json; charset=utf-8" }
            })
          )
          .catch(() =>
            new Response(JSON.stringify({ ok: false }), {
              status: 400,
              headers: { "Content-Type": "application/json; charset=utf-8" }
            })
          )
      );
      return;
    }
    if (req.method === "GET") {
      event.respondWith(readOfflineArchiveResponse());
      return;
    }
  }

  if (req.method !== "GET") return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Navigation HTML: Navigation Preload / NetworkFirst with instant offline shell fallback
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        try {
          const preloadRes = await event.preloadResponse;
          if (preloadRes && preloadRes.ok) {
            await shellCache.put("/index.html", preloadRes.clone());
            await shellCache.put("/", preloadRes.clone());
            return preloadRes;
          }
          const netRes = await fetch(req);
          if (netRes && netRes.ok) {
            await shellCache.put("/index.html", netRes.clone());
            await shellCache.put("/", netRes.clone());
            return netRes;
          }
        } catch (_) {}
        const cached =
          (await shellCache.match("/index.html")) ||
          (await shellCache.match("/")) ||
          (await caches.match(req));
        if (cached) return cached;
        return new Response(
          "<!doctype html><html lang='fr'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Mode hors ligne — Gros Grains & Épices</title><body style='font-family:system-ui,sans-serif;padding:24px;max-width:520px;margin:40px auto;color:#0f172a;background:#f8fafc'><h2 style='margin:0 0 8px'>Application hors ligne</h2><p style='margin:0 0 16px;color:#475569'>La connexion réseau est interrompue et la page n’est pas encore en cache local.</p><button onclick='location.reload()' style='padding:10px 16px;border-radius:8px;border:0;background:#5B5CE6;color:#fff;font-weight:600;cursor:pointer'>Réessayer</button></body></html>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      })()
    );
    return;
  }

  // Bypass API routes & Vite dev server HMR / unbundled module endpoints so dev reloads and API calls are never cached stale
  const isApiOrViteDev =
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/api/") ||
      url.pathname === "/sw-precache.json" ||
      url.pathname.startsWith("/@") ||
      url.pathname.startsWith("/node_modules/") ||
      url.pathname.startsWith("/src/") ||
      url.searchParams.has("t") ||
      url.searchParams.has("v") ||
      url.searchParams.has("import") ||
      url.searchParams.has("direct"));

  if (isApiOrViteDev) return;

  // Immutable Google Font binaries: CacheFirst
  if (url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      (async () => {
        const rtCache = await caches.open(RUNTIME_CACHE);
        const cached = await rtCache.match(req);
        if (cached) return cached;
        try {
          const netRes = await fetch(req);
          if (netRes && (netRes.ok || netRes.type === "opaque")) {
            await rtCache.put(req, netRes.clone());
          }
          return netRes;
        } catch (_) {
          return new Response("", { status: 504, statusText: "Offline font unavailable" });
        }
      })()
    );
    return;
  }

  // Google Fonts CSS & static assets (JS, CSS, SVG, PNG, WOFF2, manifest): StaleWhileRevalidate
  const isGoogleFontsCss = url.hostname === "fonts.googleapis.com";
  const isSameOriginStatic =
    url.origin === self.location.origin &&
    (/\.(js|mjs|css|svg|png|jpg|jpeg|webp|woff2|woff|json|webmanifest)(\?.*)?$/i.test(
      url.pathname
    ) ||
      url.pathname.startsWith("/assets/"));

  if (isGoogleFontsCss || isSameOriginStatic) {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        const rtCache = await caches.open(RUNTIME_CACHE);
        const cached = (await shellCache.match(req)) || (await rtCache.match(req));
        const fetchPromise = fetch(req)
          .then(async (netRes) => {
            if (netRes && (netRes.ok || netRes.type === "opaque")) {
              try {
                await rtCache.put(req, netRes.clone());
              } catch (_) {}
            }
            return netRes;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }
        const net = await fetchPromise;
        return (
          net ||
          new Response("", { status: 504, statusText: "Offline resource unavailable" })
        );
      })()
    );
  }
});
