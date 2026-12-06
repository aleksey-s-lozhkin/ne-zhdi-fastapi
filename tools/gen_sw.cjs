#!/usr/bin/env node
/*
  Сборка офлайн-обвязки сайта курса «Не жди»: site/sw.js и (если нет) site/manifest.webmanifest.

  Запуск:
    node tools/gen_sw.cjs                       # пересобрать sw.js; манифест создать, если нет
    node tools/gen_sw.cjs --force-manifest      # перезаписать и манифест
    node tools/gen_sw.cjs --no-manifest         # только sw.js
    node tools/gen_sw.cjs --site <каталог>      # другой каталог сайта (для проверки инструмента)

  Как работает:
    • обходит site/ и кэширует ВСЕ файлы (кроме самого sw.js и служебного мусора);
    • версия кэша = sha1 от имён и содержимого файлов, поэтому любая правка
      страницы, стиля или картинки сама обновляет кэш у читателя;
    • страницы отдаются «сначала кэш, потом сеть» (офлайн важнее свежести),
      остальное — «сначала кэш, затем сеть»;
    • манифест PWA создаётся один раз и потом не перезаписывается,
      чтобы правки Lead не затирались.

  Код возврата: 0 — собрано; 1 — нет каталога сайта.

  Внимание: этот скрипт — единственный инструмент, который пишет в site/,
  и только два файла: sw.js и (при отсутствии) manifest.webmanifest.
*/
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");

/* ---------- параметры ---------- */
function arg(name, fallback) {
  const eq = process.argv.find((a) => a.startsWith(name + "="));
  if (eq) return eq.slice(name.length + 1);
  const i = process.argv.indexOf(name);
  if (i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  return fallback;
}

const ROOT = path.resolve(__dirname, "..");
const SITE = path.resolve(ROOT, arg("--site", "site"));
const SITE_LABEL = (() => {
  const rel = path.relative(ROOT, SITE);
  return !rel || rel.startsWith("..") ? SITE : rel; // --site вне репозитория подписываем полным путём
})();
const FORCE_MANIFEST = process.argv.includes("--force-manifest");
const NO_MANIFEST = process.argv.includes("--no-manifest");

const SKIP_DIRS = new Set(["node_modules", ".git"]);
const SKIP_FILES = new Set(["sw.js", ".DS_Store"]);

const posix = (p) => p.split(path.sep).join("/");

/* ---------- обход файлов ---------- */
function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (SKIP_FILES.has(e.name) || e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(full, out);
    } else if (e.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/* ---------- манифест ---------- */
function courseMeta() {
  const file = path.join(SITE, "assets/course.js");
  const fallback = { title: "Не жди", subtitle: "FastAPI от первого запроса до прода" };
  if (!fs.existsSync(file)) return fallback;
  try {
    const src = fs.readFileSync(file, "utf8");
    const sandbox = { window: {}, self: {}, console: { log() {}, warn() {}, error() {} } };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: file, timeout: 5000 });
    const meta = sandbox.window.COURSE && sandbox.window.COURSE.meta;
    if (!meta || typeof meta !== "object") return fallback;
    return {
      title: typeof meta.title === "string" && meta.title.trim() ? meta.title.trim() : fallback.title,
      subtitle:
        typeof meta.subtitle === "string" && meta.subtitle.trim() ? meta.subtitle.trim() : fallback.subtitle,
    };
  } catch {
    // course.js может быть не готов — манифест всё равно нужен
    return fallback;
  }
}

function ensureManifest() {
  const file = path.join(SITE, "manifest.webmanifest");
  if (fs.existsSync(file) && !FORCE_MANIFEST) {
    return { created: false, file };
  }
  if (NO_MANIFEST) return { created: false, file, skipped: true };

  const meta = courseMeta();
  const name = `${meta.title} — ${meta.subtitle}`;
  const icon = path.join(SITE, "assets/img/favicon.svg");
  const manifest = {
    name,
    short_name: meta.title,
    description: meta.subtitle,
    lang: "ru",
    dir: "ltr",
    start_url: "./index.html",
    scope: "./",
    display: "standalone",
    background_color: "#faf5ea",
    theme_color: "#0f766e",
  };
  if (fs.existsSync(icon)) {
    manifest.icons = [
      { src: "assets/img/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ];
  }

  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  return { created: true, file };
}

/* ---------- sw.js ---------- */
const SW_TEMPLATE = (cacheName, precache) => `// Сгенерировано tools/gen_sw.cjs — не править руками.
// Пересобрать после добавления страниц или картинок: node tools/gen_sw.cjs
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = [
${precache.map((f) => `  "./${f}"`).join(",\n")}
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
`;

function main() {
  if (!fs.existsSync(SITE)) {
    console.error(`Нет каталога ${SITE_LABEL}/ — собирать нечего.`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(SITE, "index.html"))) {
    console.error(`${SITE_LABEL}/index.html: нет обложки — похоже, сайт ещё не собран.`);
    process.exit(1);
  }

  /* манифест — до обхода, чтобы попал в кэш */
  const manifest = ensureManifest();

  /* свежий список файлов и версия кэша */
  const files = walk(SITE)
    .map((f) => posix(path.relative(SITE, f)))
    .filter((f) => f !== "sw.js")
    .sort();

  const hash = crypto.createHash("sha1");
  for (const rel of files) {
    hash.update(rel);
    hash.update(fs.readFileSync(path.join(SITE, rel)));
  }
  const version = (process.env.SW_VERSION || hash.digest("hex")).slice(0, 8);
  const cacheName = `nz-fastapi-v${version}`;

  fs.writeFileSync(path.join(SITE, "sw.js"), SW_TEMPLATE(cacheName, files));

  const total = files.reduce((sum, rel) => sum + fs.statSync(path.join(SITE, rel)).size, 0);
  console.log(
    `${SITE_LABEL}/sw.js: кэш ${cacheName}, файлов ${files.length}, ${(total / 1024 / 1024).toFixed(2)} МБ` +
      (manifest.created ? `\n${SITE_LABEL}/manifest.webmanifest: создан (start_url ./index.html)` : "") +
      (manifest.skipped ? `\n${SITE_LABEL}/manifest.webmanifest: пропущен (--no-manifest)` : "")
  );
  if (!manifest.created && !manifest.skipped) {
    console.log(`${SITE_LABEL}/manifest.webmanifest: уже есть, не трогаю (--force-manifest — перезаписать)`);
  }
}

main();
