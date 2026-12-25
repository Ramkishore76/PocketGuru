// Service worker for PocketGuru offline-first PWA caching and background sync.

const APP_SHELL_CACHE = "pocketguru-shell-v11";
const API_CACHE = "pocketguru-api-v11";

const APP_SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const allowed = new Set([APP_SHELL_CACHE, API_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (allowed.has(key) ? null : caches.delete(key)))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isDynamicPrivateApiRequest(url) {
  return (
    url.pathname.startsWith("/auth") ||
    url.pathname.startsWith("/api/auth") ||
    url.pathname.startsWith("/students") ||
    url.pathname.startsWith("/api/students") ||
    url.pathname === "/health" ||
    url.pathname === "/api/health"
  );
}

function isCacheableApiRequest(request, url) {
  const path = url.pathname.startsWith("/api/")
    ? url.pathname.slice(4)
    : url.pathname;
  if (request.method === "GET") {
    return (
      path === "/lessons" ||
      /^\/lessons\/\d+$/.test(path) ||
      /^\/lessons\/\d+\/quiz$/.test(path) ||
      /^\/lessons\/\d+\/offline-bundle$/.test(path) ||
      /^\/lessons\/\d+\/faq$/.test(path) ||
      /^\/lessons\/\d+\/progress$/.test(path) ||
      /^\/quizzes\/\d+$/.test(path)
    );
  }
  if (request.method === "POST") {
    return /^\/lessons\/\d+\/summarize$/.test(path);
  }
  return false;
}

function buildApiCacheKey(url) {
  return new Request(`${url.origin}${url.pathname}${url.search}`, {
    method: "GET",
  });
}

async function networkFirstApi(request, url) {
  const cache = await caches.open(API_CACHE);
  const cacheKey = buildApiCacheKey(url);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      await cache.put(cacheKey, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }
    return new Response(
      JSON.stringify({
        detail: "Offline and no cached response is available yet.",
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}

async function cacheFirstShell(request) {
  const cache = await caches.open(APP_SHELL_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    // Refresh in background when online without blocking offline loads.
    fetch(request)
      .then((res) => {
        if (res && res.ok) {
          cache.put(request, res.clone());
        }
      })
      .catch(() => {});
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    if (request.mode === "navigate") {
      const fallback = await cache.match("/index.html");
      if (fallback) {
        return fallback;
      }
    }
    throw new Error("Offline");
  }
}

async function networkFirstNavigate(request) {
  const cache = await caches.open(APP_SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put("/index.html", response.clone());
    }
    return response;
  } catch {
    return (
      (await cache.match("/index.html")) ||
      (await cache.match(request)) ||
      new Response("Offline", { status: 503 })
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return;
  }

  if (isDynamicPrivateApiRequest(url)) {
    return;
  }

  if (isCacheableApiRequest(request, url)) {
    event.respondWith(networkFirstApi(request, url));
    return;
  }

  // Always fetch fresh HTML on page navigation so deploys update immediately.
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(networkFirstNavigate(request));
    return;
  }

  if (request.method === "GET" && url.origin === self.location.origin) {
    event.respondWith(cacheFirstShell(request));
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "pocketguru-sync") {
    event.waitUntil(
      self.clients.matchAll({ type: "window" }).then((clients) => {
        clients.forEach((client) =>
          client.postMessage({ type: "TRIGGER_SYNC" })
        );
      })
    );
  }
});
