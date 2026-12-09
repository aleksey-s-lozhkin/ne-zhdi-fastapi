#!/usr/bin/env node
/*
  Строгая проверка сайта курса «Не жди: FastAPI от первого запроса до прода».

  Запуск: node tools/check.cjs [--site <каталог>] [--soft]

  Что проверяется:
    • все относительные href/src/css-url ведут на существующие файлы (с учётом
      регистра букв — GitHub Pages регистрозависим, macOS — нет);
    • якоря href="#..." и page.html#... ведут на существующий id; id, которые рисует
      JS из course.js (части на roadmap.html), учтены отдельным списком;
    • у каждой <img> есть alt и width/height; ровно один <h1> на страницу;
    • нет заглушек: TODO, FIXME, Lorem ipsum, placeholder, «заглушка»;
    • нет дублей id и абсолютных путей вида "/assets/...";
    • страницы из site/ соответствуют записям window.COURSE в site/assets/course.js
      и наоборот: у каждой обязательной страницы есть файл, у каждого файла — запись.
      Записи с ready:false — запланированные дни, файла для них пока быть не может;
    • шрифты/картинки, на которые ссылается style.css, существуют;
    • site/sw.js не устарел относительно файлов сайта, манифест на месте;
    • внешних CDN нет (сайт должен работать офлайн), размеры файлов разумные.

  Код возврата:
    0 — ошибок нет (предупреждения не валят проверку);
    1 — есть хотя бы одна ошибка.
  С флагом --soft всё выводится как отчёт, код возврата 0 (для черновиков).

  Каталог site/ — зона Lead. Скрипт ничего не пишет: только читает и печатает.
*/
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

/* ---------- параметры командной строки ---------- */
function arg(name, fallback) {
  const eq = process.argv.find((a) => a.startsWith(name + "="));
  if (eq) return eq.slice(name.length + 1);
  const i = process.argv.indexOf(name);
  if (i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  return fallback;
}

const ROOT = path.resolve(__dirname, "..");
const SOFT = process.argv.includes("--soft");
const SITE = path.resolve(ROOT, arg("--site", "site"));
const SITE_LABEL = (() => {
  const rel = path.relative(ROOT, SITE);
  return !rel || rel.startsWith("..") ? SITE : rel; // --site вне репозитория подписываем полным путём
})();

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const posix = (p) => p.split(path.sep).join("/");
const relSite = (full) => posix(path.relative(SITE, full));
const pageLabel = (rel) => `${SITE_LABEL}/${rel}`;

/* ---------- обход файлов ---------- */
const SKIP_DIRS = new Set(["node_modules", ".git", "_drafts", "snippets"]);

function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name === ".DS_Store" || e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(full, out);
    } else if (e.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/* ---------- источник правды: course.js ---------- */
function readCourse() {
  const file = path.join(SITE, "assets/course.js");
  if (!fs.existsSync(file)) {
    err(`${SITE_LABEL}/assets/course.js: нет файла — без него не проверить список страниц`);
    return null;
  }

  let src;
  try {
    src = fs.readFileSync(file, "utf8");
  } catch (e) {
    err(`${SITE_LABEL}/assets/course.js: не читается (${e.message})`);
    return null;
  }

  let course;
  try {
    // course.js — обычный браузерный скрипт: выполняем в песочнице и забираем window.COURSE
    const sandbox = {
      window: {},
      self: {},
      console: { log() {}, warn() {}, error() {} },
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: file, timeout: 5000 });
    course = sandbox.window.COURSE;
  } catch (e) {
    err(`${SITE_LABEL}/assets/course.js: не выполняется (${e.message})`);
    return null;
  }
  if (!course || typeof course !== "object") {
    err(`${SITE_LABEL}/assets/course.js: файл не задаёт window.COURSE`);
    return null;
  }

  const entries = [];
  const fileRe = /\.html$/i;

  const add = (obj, kind, part) => {
    if (!obj || typeof obj !== "object") {
      err(`course.js: в ${kind} попала не запись, а ${typeof obj}`);
      return;
    }
    const label = obj.id || obj.file || "(без id)";
    const file = typeof obj.file === "string" ? obj.file.trim() : "";
    if (!file) err(`course.js: у записи «${label}» (${kind}) нет поля file`);
    if (file) {
      if (file.startsWith("/") || file.includes("..")) {
        err(`course.js: у записи «${label}» file=«${file}» — путь должен быть относительным внутри site/`);
      } else if (!fileRe.test(file)) {
        err(`course.js: у записи «${label}» file=«${file}» — ожидается *.html`);
      }
    }
    if (!obj.id && typeof obj.id !== "number") err(`course.js: у записи «${label}» нет id`);
    // ready:false — запланированная, но ещё не написанная страница; файла может не быть
    const ready = obj.ready !== false;
    if (obj.ready !== undefined && typeof obj.ready !== "boolean") {
      warn(`course.js: у записи «${label}» ready=${JSON.stringify(obj.ready)} — ожидается true/false`);
    }
    entries.push({
      file: file ? posix(file.replace(/^\.\//, "")) : "",
      id: obj.id != null ? String(obj.id) : "",
      kind,
      part: part ? part.id || part.title : "",
      title: obj.title || "",
      day: obj.day,
      ready,
    });
  };

  if (Array.isArray(course.parts) && course.parts.length) {
    for (const p of course.parts) {
      // в course.js дни называются daysList; days тоже поддерживаем
      const days = Array.isArray(p.daysList) ? p.daysList : Array.isArray(p.days) ? p.days : null;
      if (!days) {
        err(`course.js: у части «${p.id || p.title || "?"}» нет daysList[]`);
        continue;
      }
      for (const d of days) add(d, "daysList", p);
    }
  } else if (Array.isArray(course.pages) && course.pages.length) {
    // запасной вариант — старая схема из серии уроков
    for (const d of course.pages) add(d, "pages", null);
  } else {
    err("course.js: нет ни parts[].daysList[], ни parts[].days[], ни pages[]");
  }

  if (Array.isArray(course.extra)) {
    for (const d of course.extra) add(d, "extra", null);
  }

  /* метаданные и целостность списка */
  const meta = course.meta && typeof course.meta === "object" ? course.meta : {};
  const dayEntries = entries.filter((e) => e.kind === "daysList" || e.kind === "pages");
  if (typeof meta.days === "number" && dayEntries.length && meta.days !== dayEntries.length) {
    warn(`course.js: meta.days=${meta.days}, а записей дней ${dayEntries.length}`);
  }

  const seenFiles = new Map();
  const seenIds = new Map();
  for (const e of entries) {
    if (e.file) {
      if (seenFiles.has(e.file)) {
        err(`course.js: файл «${e.file}» указан дважды (${seenFiles.get(e.file)} и ${e.kind})`);
      } else {
        seenFiles.set(e.file, e.kind);
      }
    }
    if (e.id) {
      if (seenIds.has(e.id)) {
        err(`course.js: id «${e.id}» указан дважды (${seenIds.get(e.id)} и ${e.kind})`);
      } else {
        seenIds.set(e.id, e.kind);
      }
    }
  }

  const dayNums = dayEntries.map((e) => e.day).filter((n) => typeof n === "number");
  const dupDays = dayNums.filter((n, i) => dayNums.indexOf(n) !== i);
  if (dupDays.length) err(`course.js: номера дней повторяются: ${[...new Set(dupDays)].join(", ")}`);
  const sorted = [...new Set(dayNums)].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] !== sorted[i - 1] + 1) gaps.push(`${sorted[i - 1]}→${sorted[i]}`);
  }
  if (gaps.length) warn(`course.js: дни идут с пропусками: ${gaps.join(", ")}`);

  return { entries, meta, file };
}

/* ---------- проверка пути с учётом регистра ---------- */
/*
  GitHub Pages отдаёт файлы с точным совпадением имён, а macOS — нет.
  Поэтому проверяем каждый сегмент пути через readdir.
  Возвращает { ok, isDir, missing, caseAs }.
*/
function checkPathExact(absTarget) {
  const rel = path.relative(SITE, absTarget);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return { ok: false, outside: true };

  const segs = rel === "" ? [] : rel.split(path.sep);
  let cur = SITE;
  for (let i = 0; i < segs.length; i++) {
    let names;
    try {
      names = fs.readdirSync(cur);
    } catch {
      return { ok: false, missing: segs.slice(0, i + 1).join("/") };
    }
    const seg = segs[i];
    if (!names.includes(seg)) {
      const alt = names.find((n) => n.toLowerCase() === seg.toLowerCase());
      return { ok: false, missing: segs.slice(0, i + 1).join("/"), caseAs: alt || null };
    }
    cur = path.join(cur, seg);
  }

  let st;
  try {
    st = fs.statSync(cur);
  } catch {
    return { ok: false, missing: rel };
  }
  return { ok: true, isDir: st.isDirectory(), abs: cur };
}

/* ---------- разбор ссылок и картинок страницы ---------- */
const REF_TAGS = {
  a: ["href"],
  area: ["href"],
  img: ["src", "srcset"],
  link: ["href"],
  script: ["src"],
  source: ["src", "srcset"],
  video: ["src", "poster"],
  audio: ["src"],
  iframe: ["src"],
  embed: ["src"],
  track: ["src"],
  object: ["data"],
  use: ["href"],
  image: ["href"],
};

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/*
  Содержимое inline <script>/<style>/<template> — это код, а не разметка:
  регулярка тегов находит в нём строки вида href="' + d.file + '" и даёт ложные срабатывания.
  Маскируем тело, сохраняя переводы строк (чтобы номера строк не поехали).
*/
function maskDynamic(html) {
  const blank = (s) => s.replace(/[^\n]/g, " ");
  return html
    .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => open + blank(body) + close)
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, body, close) => open + blank(body) + close)
    .replace(/(<template\b[^>]*>)([\s\S]*?)(<\/template>)/gi, (m, open, body, close) => open + blank(body) + close);
}

function attrsOf(tagBody) {
  const attrs = new Map();
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m;
  while ((m = re.exec(tagBody))) {
    const name = m[1].toLowerCase();
    if (!attrs.has(name)) attrs.set(name, m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]);
  }
  return attrs;
}

function collectRefs(html) {
  const refs = [];
  const tagRe = /<([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const tagName = m[1].toLowerCase();
    const names = REF_TAGS[tagName];
    if (!names) continue;
    const attrs = attrsOf(m[2]);
    const offset = m.index;
    /* canonical и alternate — абсолютные URL на этот же сайт; офлайн их не грузит */
    const rel = (attrs.get("rel") || "").toLowerCase();
    if (tagName === "link" && (rel === "canonical" || rel === "alternate")) continue;
    for (const name of names) {
      const val = attrs.get(name);
      if (val === undefined) continue;
      if (name === "srcset") {
        for (const candidate of val.split(",")) {
          const url = candidate.trim().split(/\s+/)[0];
          if (url) refs.push({ tagName, attr: name, rawUrl: url, offset });
        }
      } else {
        refs.push({ tagName, attr: name, rawUrl: val, offset });
      }
    }
  }
  return refs;
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function decodeUriSafe(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}


/* ---------- якоря: id внутри HTML-страниц ----------
   Части на roadmap.html рисуются из course.js, поэтому их id известны заранее
   и не встречаются в разметке — добавляем их в белый список по course.js. */
const idCache = new Map();
const dynamicIds = new Map();
function staticIds(abs) {
  if (idCache.has(abs)) return idCache.get(abs);
  let ids = new Set();
  try {
    const text = fs.readFileSync(abs, "utf8");
    for (const m of text.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
  } catch {
    /* ignore */
  }
  idCache.set(abs, ids);
  return ids;
}
function getDynamicIds(abs) {
  if (dynamicIds.has(abs)) return dynamicIds.get(abs);
  const ids = new Set();
  if (path.basename(abs) === "roadmap.html") {
    try {
      const course = fs.readFileSync(path.join(SITE, "assets/course.js"), "utf8");
      for (const m of course.matchAll(/\bid:\s*"(p\d+)"/g)) ids.add(m[1]);
    } catch {
      /* ignore */
    }
  }
  dynamicIds.set(abs, ids);
  return ids;
}
function checkAnchor(where, label, absTarget, frag) {
  if (!frag) return;
  if (!absTarget.toLowerCase().endsWith(".html")) return; // ссылки на pdf/sw.js и т. п. не имеют якорей
  if (staticIds(absTarget).has(frag) || getDynamicIds(absTarget).has(frag)) return;
  err(`${where}: якорь «#${frag}» — в ${label} нет элемента с id="${frag}"`);
}

/* ссылка проверяется один раз: возвращает статус */
function checkRef(ref, pageRel, pageFull, html, counters) {
  const where = `${pageLabel(pageRel)}:${lineOf(html, ref.offset)}`;
  const raw = ref.rawUrl.trim();
  if (!raw) return;
  counters.refs++;

  // внешние ссылки и схемы не проверяем по файлам
  if (/^(https?:)?\/\//i.test(raw)) {
    /* единственное разрешённое внешнее исключение — счётчик Cloudflare (AGENTS §1.8) */
    if (/static\.cloudflareinsights\.com\/beacon\.min\.js/i.test(raw)) return;
    if (ref.tagName !== "a" && ref.tagName !== "area" && ref.tagName !== "use") {
      warn(`${where}: внешний ресурс ${raw} — сайт должен открываться офлайн, положи файл локально`);
    }
    return;
  }
  if (SCHEME_RE.test(raw)) return; // mailto:, tel:, data:, javascript: и т. п.
  if (raw.startsWith("#")) {
    checkAnchor(where, pageRel, pageFull, raw.slice(1));
    return;
  }

  if (raw.startsWith("/")) {
    err(
      `${where}: абсолютный путь «${raw}» — на GitHub Pages сайт живёт в подкаталоге /ne-zhdi-fastapi/, ` +
        `такая ссылка сломается; нужен относительный путь`
    );
    return;
  }

  const clean = raw.split("#")[0].split("?")[0];
  if (!clean) return;
  const decoded = decodeUriSafe(clean);
  const abs = path.resolve(path.dirname(pageFull), decoded);

  const res = checkPathExact(abs);
  if (!res.ok) {
    if (res.outside) {
      err(`${where}: ссылка «${raw}» выходит за пределы ${SITE_LABEL}/`);
    } else if (res.caseAs) {
      err(
        `${where}: ссылка «${raw}» — на диске «${res.caseAs}»; на GitHub Pages регистр важен, ` +
          `локально ошибка не видна`
      );
    } else {
      err(`${where}: битая ссылка «${raw}» — файла ${SITE_LABEL}/${res.missing} нет`);
    }
    return;
  }

  if (raw.includes("#")) {
    const frag = decodeUriSafe(raw.split("#")[1] || "");
    if (frag && !res.isDir) checkAnchor(where, path.relative(SITE, abs), abs, frag);
  }

  if (res.isDir) {
    if (ref.tagName === "a" || ref.tagName === "area") {
      const inside = checkPathExact(path.join(abs, "index.html"));
      if (!inside.ok) {
        err(`${where}: ссылка «${raw}» ведёт на каталог, а index.html в нём нет`);
      }
    } else {
      err(`${where}: «${raw}» — это каталог, а нужен файл`);
    }
  }
}

/* ---------- проверка одной страницы ---------- */
function checkPage(rel, courseMap, counters) {
  const full = path.join(SITE, rel);
  let html;
  try {
    html = fs.readFileSync(full, "utf8");
  } catch (e) {
    err(`${pageLabel(rel)}: не читается (${e.message})`);
    return;
  }
  const prefix = pageLabel(rel);
  counters.pages++;
  // разметка без содержимого inline-скриптов/стилей: по ней ищем ссылки, теги и id
  const markup = maskDynamic(html);

  /* каркас документа */
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  if (!title || !title.trim()) err(`${prefix}: нет <title>`);
  if (!/<html[^>]+lang\s*=\s*"ru"/i.test(html)) warn(`${prefix}: нет <html lang="ru">`);
  if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(html)) warn(`${prefix}: нет meta viewport`);
  if (!/<meta[^>]+name\s*=\s*["']description["']/i.test(html)) warn(`${prefix}: нет meta description`);

  /* ровно один h1 */
  const h1 = [...markup.matchAll(/<h1\b[^>]*>/gi)];
  if (h1.length !== 1) {
    err(`${prefix}: заголовков <h1> ${h1.length}, должен быть ровно 1`);
  }

  /* дубли id */
  const ids = [...markup.matchAll(/\sid\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (dupIds.length) err(`${prefix}: дубли id: ${dupIds.join(", ")}`);

  /* ссылки, скрипты, стили, картинки */
  for (const ref of collectRefs(markup)) checkRef(ref, rel, full, html, counters);

  /* url(...) внутри style="..." — тоже ссылка на файл (например, фон-картинка) */
  const styleRe = /\bstyle\s*=\s*"([^"]*)"/gi;
  let sm;
  while ((sm = styleRe.exec(markup))) {
    for (const u of sm[1].matchAll(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi)) {
      checkRef({ tagName: "style-url", attr: "url", rawUrl: u[2], offset: sm.index }, rel, full, html, counters);
    }
  }

  /* картинки: alt и width/height */
  const imgRe = /<img\b([^>]*)>/gi;
  let im;
  while ((im = imgRe.exec(markup))) {
    counters.imgs++;
    const attrs = attrsOf(im[1]);
    const where = `${prefix}:${lineOf(html, im.index)}`;
    const src = attrs.get("src");
    if (!src) err(`${where}: <img> без src`);
    if (!attrs.has("alt")) err(`${where}: у картинки ${src || "?"} нет alt`);
    if (!attrs.has("width") || !attrs.has("height")) {
      err(`${where}: у картинки ${src || "?"} нет width/height (страница «прыгает» при загрузке)`);
    }
  }

  /* заглушки */
  const text = markup
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z0-9#]+;/gi, " ");
  const placeholders = [];
  if (/\bTODO\b/.test(html)) placeholders.push("TODO");
  if (/\bFIXME\b/.test(html)) placeholders.push("FIXME");
  if (/lorem\s+ipsum/i.test(text)) placeholders.push("Lorem ipsum");
  if (/\bplaceholder\b/i.test(text)) placeholders.push("placeholder");
  if (/заглушк/i.test(text)) placeholders.push("«заглушка»");
  if (placeholders.length) {
    err(`${prefix}: слова-заглушки: ${placeholders.join(", ")}`);
  }

  /* подсветка кода: у <pre><code> должен быть lang-класс, иначе highlight.js молчит */
  const codeBlocks = [...markup.matchAll(/<pre\b[^>]*>\s*<code\b([^>]*)>/gi)];
  for (const cb of codeBlocks) {
    const attrs = attrsOf(cb[1]);
    const cls = attrs.get("class") || "";
    if (!/lang-/.test(cls)) warn(`${prefix}: блок кода без class="lang-…" — не подсветится`);
  }

  /* data-page: по нему app.js находит страницу в course.js */
  const bodyTag = (html.match(/<body\b[^>]*>/i) || [""])[0];
  const dataPage = attrsOf(bodyTag.slice(5, -1)).get("data-page") || "";
  const known = courseMap.get(rel);
  if (known) {
    if (!dataPage) {
      warn(`${prefix}: нет body[data-page], app.js не узнает страницу «${known.id}»`);
    } else if (dataPage !== known.id) {
      warn(`${prefix}: body[data-page]="${dataPage}", а в course.js id="${known.id}"`);
    }
  }

  /* размер страницы */
  const size = Buffer.byteLength(html, "utf8");
  if (size > 300 * 1024) warn(`${prefix}: страница большая — ${(size / 1024).toFixed(0)} КБ`);
}

/* ---------- наличие обязательных файлов сайта ---------- */
function checkSiteSkeleton() {
  if (!fs.existsSync(SITE)) {
    err(`${SITE_LABEL}/: каталога сайта нет — проверять нечего`);
    return false;
  }
  if (!fs.existsSync(path.join(SITE, "index.html"))) {
    err(`${SITE_LABEL}/index.html: нет обложки`);
  }
  for (const [rel, what] of [
    ["assets/style.css", "стили"],
    ["assets/course.js", "список страниц (единственный источник правды)"],
    ["assets/app.js", "поведение страниц"],
    ["assets/highlight.js", "подсветка кода"],
  ]) {
    if (!fs.existsSync(path.join(SITE, rel))) err(`${SITE_LABEL}/${rel}: нет файла — ${what}`);
  }
  const fonts = path.join(SITE, "assets/fonts");
  if (!fs.existsSync(fonts) || !fs.readdirSync(fonts).some((f) => /\.(woff2?|otf|ttf)$/i.test(f))) {
    warn(`${SITE_LABEL}/assets/fonts: нет локальных шрифтов — сайт потеряет типографику офлайн`);
  }
  return true;
}

/* ---------- style.css: url(...) и @import ---------- */
function checkCss() {
  const file = path.join(SITE, "assets/style.css");
  if (!fs.existsSync(file)) return;
  let css;
  try {
    css = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  const urls = [];
  for (const m of css.matchAll(/url\(\s*(["']?)([^)"']+)\1\s*\)/g)) urls.push(m[2].trim());
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']/g)) urls.push(m[1].trim());

  const seen = new Set();
  for (const url of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    if (/^data:/i.test(url) || url.startsWith("#")) continue;
    if (/^(https?:)?\/\//i.test(url)) {
      warn(`${SITE_LABEL}/assets/style.css: внешний ресурс ${url} — сайт должен быть без CDN`);
      continue;
    }
    const clean = url.split("#")[0].split("?")[0];
    if (!clean) continue;
    const abs = path.resolve(path.dirname(file), decodeUriSafe(clean));
    const res = checkPathExact(abs);
    if (!res.ok) {
      if (res.outside) err(`${SITE_LABEL}/assets/style.css: url(«${url}») ведёт за пределы ${SITE_LABEL}/`);
      else if (res.caseAs) err(`${SITE_LABEL}/assets/style.css: url(«${url}») — на диске «${res.caseAs}», регистр важен`);
      else err(`${SITE_LABEL}/assets/style.css: url(«${url}») — файла нет`);
    }
  }
}

/* ---------- сервис-воркер и манифест ---------- */
function checkOffline(allFiles) {
  const sw = path.join(SITE, "sw.js");
  const manifest = path.join(SITE, "manifest.webmanifest");

  /* подключены ли манифест и service worker к страницам: сами файлы офлайна не включают */
  const texts = [];
  for (const f of allFiles) {
    if (!/\.(html|js)$/i.test(f) || path.basename(f) === "sw.js") continue;
    try {
      texts.push(fs.readFileSync(f, "utf8"));
    } catch {
      /* ignore */
    }
  }
  const manifestLinked = texts.some((t) => /<link\b[^>]*rel\s*=\s*["']manifest["']/i.test(t));
  const swRegistered = texts.some((t) => /serviceWorker\s*\.\s*register|navigator\.serviceWorker/i.test(t));
  if (fs.existsSync(manifest) && !manifestLinked) {
    warn(`${SITE_LABEL}/manifest.webmanifest есть, но ни одна страница не подключает <link rel="manifest">`);
  }
  if (fs.existsSync(sw) && !swRegistered) {
    warn(`${SITE_LABEL}/sw.js есть, но serviceWorker не регистрируется ни на одной странице — офлайн не заработает`);
  }

  if (!fs.existsSync(sw)) {
    warn(`${SITE_LABEL}/sw.js: нет офлайн-кэша — собери node tools/gen_sw.cjs`);
  } else {
    let src = "";
    try {
      src = fs.readFileSync(sw, "utf8");
    } catch {
      /* ignore */
    }
    const m = src.match(/PRECACHE\s*=\s*\[([\s\S]*?)\]/);
    if (!m) {
      warn(`${SITE_LABEL}/sw.js: не найден список PRECACHE — пересобери node tools/gen_sw.cjs`);
    } else {
      const listed = [...m[1].matchAll(/["']\.\/([^"']+)["']/g)].map((x) => x[1]);
      const need = allFiles.map((f) => relSite(f)).filter((f) => f !== "sw.js");
      const missing = need.filter((f) => !listed.includes(f));
      const extra = listed.filter((f) => !need.includes(f));
      if (missing.length) {
        warn(
          `${SITE_LABEL}/sw.js устарел: не кэширует ${missing.length} файл(ов) ` +
            `(${missing.slice(0, 4).join(", ")}${missing.length > 4 ? ", …" : ""}) — node tools/gen_sw.cjs`
        );
      }
      if (extra.length) {
        warn(
          `${SITE_LABEL}/sw.js: в кэше ${extra.length} несуществующих файл(ов) ` +
            `(${extra.slice(0, 4).join(", ")}${extra.length > 4 ? ", …" : ""}) — node tools/gen_sw.cjs`
        );
      }
    }
  }

  if (!fs.existsSync(manifest)) {
    warn(`${SITE_LABEL}/manifest.webmanifest: нет PWA-манифеста — создаст node tools/gen_sw.cjs`);
    return;
  }
  try {
    const data = JSON.parse(fs.readFileSync(manifest, "utf8"));
    if (!data.name) warn(`${SITE_LABEL}/manifest.webmanifest: нет name`);
    if (!data.start_url) warn(`${SITE_LABEL}/manifest.webmanifest: нет start_url`);
    for (const icon of Array.isArray(data.icons) ? data.icons : []) {
      if (!icon.src || /^(https?:)?\/\//i.test(icon.src)) {
        if (icon.src) warn(`${SITE_LABEL}/manifest.webmanifest: иконка ${icon.src} — внешняя`);
        continue;
      }
      const res = checkPathExact(path.resolve(SITE, icon.src));
      if (!res.ok) err(`${SITE_LABEL}/manifest.webmanifest: иконки ${icon.src} нет`);
    }
  } catch (e) {
    err(`${SITE_LABEL}/manifest.webmanifest: не разбирается как JSON (${e.message})`);
  }
}

/* ---------- размеры файлов ---------- */
function checkSizes(allFiles) {
  let total = 0;
  for (const f of allFiles) {
    let st;
    try {
      st = fs.statSync(f);
    } catch {
      continue;
    }
    total += st.size;
    const rel = relSite(f);
    if (!/\.(webp|png|jpe?g|gif|avif|svg)$/i.test(f)) continue;
    const kb = st.size / 1024;
    if (/\.gif$/i.test(f)) {
      // у гифки-маскота свой лимит из брифа
      if (kb > 400) warn(`${SITE_LABEL}/${rel}: ${kb.toFixed(0)} КБ > 400 КБ (маскот должен быть легче)`);
    } else if (kb > 320) {
      warn(`${SITE_LABEL}/${rel}: ${kb.toFixed(0)} КБ — тяжеловато для страницы`);
    }
  }
  if (total > 40 * 1024 * 1024) {
    warn(`сайт весит ${(total / 1024 / 1024).toFixed(1)} МБ — многовато для офлайн-кэша`);
  }
}

/* ---------- запуск ---------- */
function run() {
  if (!checkSiteSkeleton()) {
    report();
    return;
  }

  const course = readCourse();
  const courseEntries = course ? course.entries : [];
  const courseMap = new Map();
  for (const e of courseEntries) if (e.file) courseMap.set(e.file, e);

  /* все страницы сайта */
  const allFiles = walk(SITE);
  const pages = allFiles
    .filter((f) => /\.html$/i.test(f) && !path.basename(f).startsWith("_"))
    .map(relSite)
    .sort((a, b) => (a === "index.html" ? -1 : b === "index.html" ? 1 : a.localeCompare(b)));

  if (!pages.length) {
    err(`${SITE_LABEL}/: страниц нет — сайт ещё не собран (проверять нечего)`);
    report();
    return;
  }

  /* соответствие страниц course.js */
  const allowedUnlisted = new Set(["index.html", "404.html"]); // обложка и страница ошибки — неявные
  const pageSet = new Set(pages);
  const knownFiles = new Set();

  for (const e of courseEntries) {
    if (!e.file) continue;
    knownFiles.add(e.file);
    if (pageSet.has(e.file)) {
      if (!e.ready) {
        warn(`course.js: страница «${e.file}» уже есть, но помечена ready:false — поставь ready:true`);
      }
      continue;
    }
    if (e.ready) {
      err(`course.js: страница «${e.file}» (${e.id || e.title}) объявлена готовой, но файла ${SITE_LABEL}/${e.file} нет`);
    }
    // ready:false — запланированный день, файла пока нет: это норма
  }

  for (const p of pages) {
    if (knownFiles.has(p)) continue;
    if (allowedUnlisted.has(p)) continue;
    err(`${pageLabel(p)}: страницы нет в course.js — добавь запись, иначе её не видно в навигации`);
  }

  /* проверки страниц */
  const counters = { pages: 0, refs: 0, imgs: 0 };
  for (const rel of pages) checkPage(rel, courseMap, counters);

  checkCss();
  checkOffline(allFiles);
  checkSizes(allFiles);

  report(counters, pages.length, courseEntries);
}

function report(counters, pageCount, courseEntries) {
  const uniqueErrors = [...new Set(errors)];
  const uniqueWarnings = [...new Set(warnings)];

  if (uniqueErrors.length) {
    console.log(`\n❌ Ошибки (${uniqueErrors.length}):`);
    for (const e of uniqueErrors) console.log("  • " + e);
  }
  if (uniqueWarnings.length) {
    console.log(`\n⚠️  Предупреждения (${uniqueWarnings.length}):`);
    for (const w of uniqueWarnings) console.log("  · " + w);
  }

  const summary = counters
    ? `страниц ${pageCount}, записей в course.js ${courseEntries.length}, картинок ${counters.imgs}, проверено ссылок ${counters.refs}`
    : "";
  if (!uniqueErrors.length && !uniqueWarnings.length) {
    console.log(`\n✅ Всё чисто: ${summary}.`);
  } else if (!uniqueErrors.length) {
    console.log(`\n✅ Ошибок нет: ${summary}.`);
  } else {
    console.log(`\n❌ ${uniqueErrors.length} ошибк(и): ${summary}.`);
  }

  if (SOFT) {
    console.log("(--soft: режим отчёта, код возврата 0)");
    process.exit(0);
  }
  process.exit(uniqueErrors.length ? 1 : 0);
}

run();
