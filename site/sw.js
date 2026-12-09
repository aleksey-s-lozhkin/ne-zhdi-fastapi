// Сгенерировано tools/gen_sw.cjs — не править руками.
// Пересобрать после добавления страниц или картинок: node tools/gen_sw.cjs
const CACHE = "nz-fastapi-ve1843af7";
const PRECACHE = [
  "./1f035fa48bac72c9203055db8124b023.txt",
  "./404.html",
  "./assets/app.js",
  "./assets/course.js",
  "./assets/fonts/Inter-Italic.otf",
  "./assets/fonts/Inter-Regular.otf",
  "./assets/fonts/Inter-SemiBold.otf",
  "./assets/fonts/JetBrainsMono-Bold.ttf",
  "./assets/fonts/JetBrainsMono-Italic.ttf",
  "./assets/fonts/JetBrainsMono-Regular.ttf",
  "./assets/highlight.js",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/favicon-32.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/img/favicon.svg",
  "./assets/img/og-cover.png",
  "./assets/img/osya-avatar.webp",
  "./assets/img/osya-hero.webp",
  "./assets/img/osya.gif",
  "./assets/maps/background-vs-queue.svg",
  "./assets/maps/blocking-loop.svg",
  "./assets/maps/cache-cycle.svg",
  "./assets/maps/db-layer.svg",
  "./assets/maps/docker-layers.svg",
  "./assets/maps/event-loop.svg",
  "./assets/maps/http-cycle.svg",
  "./assets/maps/jwt-anatomy.svg",
  "./assets/maps/login-flow.svg",
  "./assets/maps/migrations.svg",
  "./assets/maps/n-plus-one.svg",
  "./assets/maps/ownership.svg",
  "./assets/maps/palka-structure.svg",
  "./assets/maps/prod-topology.svg",
  "./assets/maps/pydantic-validation.svg",
  "./assets/maps/refresh-cycle.svg",
  "./assets/maps/request-path.svg",
  "./assets/maps/sse-vs-ws.svg",
  "./assets/maps/sync-vs-async.svg",
  "./assets/maps/tasks.svg",
  "./assets/maps/test-pipeline.svg",
  "./assets/style.css",
  "./day-01.html",
  "./day-02.html",
  "./day-03.html",
  "./day-04.html",
  "./day-05.html",
  "./day-06.html",
  "./day-07.html",
  "./day-08.html",
  "./day-09.html",
  "./day-10.html",
  "./day-11.html",
  "./day-12.html",
  "./day-13.html",
  "./day-14.html",
  "./day-15.html",
  "./day-16.html",
  "./day-17.html",
  "./day-18.html",
  "./day-19.html",
  "./day-20.html",
  "./day-21.html",
  "./day-22.html",
  "./day-23.html",
  "./day-24.html",
  "./day-25.html",
  "./day-26.html",
  "./day-27.html",
  "./day-28.html",
  "./day-29.html",
  "./day-30.html",
  "./day-31.html",
  "./day-32.html",
  "./day-33.html",
  "./day-34.html",
  "./day-35.html",
  "./day-36.html",
  "./day-37.html",
  "./day-38.html",
  "./day-39.html",
  "./day-40.html",
  "./day-41.html",
  "./day-42.html",
  "./day-43.html",
  "./day-44.html",
  "./day-45.html",
  "./day-46.html",
  "./day-47.html",
  "./day-48.html",
  "./day-49.html",
  "./day-50.html",
  "./day-51.html",
  "./day-52.html",
  "./day-53.html",
  "./day-54.html",
  "./day-55.html",
  "./day-56.html",
  "./day-57.html",
  "./day-58.html",
  "./day-59.html",
  "./day-60.html",
  "./day-61.html",
  "./day-62.html",
  "./diagnostic.html",
  "./index.html",
  "./install.html",
  "./manifest.webmanifest",
  "./roadmap.html",
  "./robots.txt",
  "./sitemap.xml"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isHTML = (req) =>
  req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  // Страницы: сначала кэш (офлайн важнее свежести), обновление — фоном.
  if (isHTML(req)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const cached = await c.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res && res.ok) c.put(req, res.clone()); return res; })
        .catch(() => cached || c.match("./index.html"));
      return cached || fresh;
    })());
    return;
  }

  // Остальное: кэш, затем сеть.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && req.url.startsWith(self.location.origin)) c.put(req, res.clone());
      return res;
    } catch {
      return new Response("Офлайн: файл не в кэше", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  })());
});
