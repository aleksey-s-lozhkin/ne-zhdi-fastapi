#!/usr/bin/env node
/*
  SEO-слой курса: canonical, Open Graph / Twitter-карточки, JSON-LD,
  sitemap.xml, robots.txt и сниппет аналитики Cloudflare Web Analytics.

  Запуск: node tools/gen_seo.cjs [--site <каталог>]
  Скрипт идемпотентный: блоки помечены комментариями seo:start/end и
  analytics:start/end, повторный запуск заменяет их, а не дублирует.
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const ROOT = path.resolve(__dirname, "..");
const SITE = path.resolve(ROOT, arg("--site", "site"));
const BASE = "https://aleksey-s-lozhkin.github.io/ne-zhdi-fastapi/";
const OG_IMAGE = BASE + "assets/img/og-cover.png";
const TODAY = new Date().toISOString().slice(0, 10);
const CF_TOKEN = "015279fcf9f04f0f93cbac29076f8819";

/* course.js — единственный источник правды о страницах */
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(SITE, "assets/course.js"), "utf8"), ctx);
const COURSE = ctx.window.COURSE;

const pages = [];
pages.push({ file: "index.html", title: "Не жди — FastAPI от первого запроса до прода", priority: "1.0", changefreq: "weekly" });
pages.push({ file: "roadmap.html", title: "Карта курса", priority: "0.8", changefreq: "monthly" });
for (const p of COURSE.parts) {
  for (const d of p.daysList) {
    if (!d.ready) continue;
    pages.push({ file: d.file, title: `День ${d.day}. ${d.title}`, priority: "0.7", changefreq: "monthly" });
  }
}
for (const e of COURSE.extra) {
  if (!pages.some((p) => p.file === e.file)) {
    pages.push({ file: e.file, title: e.title, priority: "0.6", changefreq: "monthly" });
  }
}

const escapeAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function pageUrl(file) {
  return file === "index.html" ? BASE : BASE + file;
}

/* заголовок и описание берём из самой страницы: они уже написаны под каждый день */
function readMeta(file) {
  const html = fs.readFileSync(path.join(SITE, file), "utf8");
  const t = html.match(/<title>([\s\S]*?)<\/title>/i);
  const d = html.match(/<meta\s+name="description"\s+content="([\s\S]*?)"\s*>/i);
  return {
    title: t ? t[1].trim() : "",
    description: d ? d[1].trim() : "",
  };
}

function seoBlock(file) {
  const { title, description } = readMeta(file);
  const page = pages.find((p) => p.file === file);
  const url = pageUrl(file);
  const t = escapeAttr(title || page.title);
  const d = escapeAttr(description || "Курс по FastAPI: 62 дня, сквозной проект «Полка», асинхронность, PostgreSQL, тесты, Docker и деплой.");
  return `<!-- seo:start -->
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Не жди — FastAPI">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Не жди — FastAPI от первого запроса до прода: курс из 62 дней с осьминогом Осей">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${OG_IMAGE}">
<!-- seo:end -->
`;
}

/* JSON-LD только на обложке: Course + WebSite */
function jsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Course",
        name: "Не жди: FastAPI от первого запроса до прода",
        description:
          "Курс из 62 дней по FastAPI: асинхронность с нуля, сквозной проект «Полка», PostgreSQL и SQLAlchemy 2.0, Alembic, тесты, Docker, деплой. Порциями 30–40 минут урока в день плюс отдельная задача.",
        url: BASE,
        inLanguage: "ru",
        isAccessibleForFree: true,
        educationalLevel: "intermediate",
        teaches: [
          "асинхронность в Python: event loop, корутины, задачи",
          "FastAPI: маршруты, Pydantic, зависимости, роутеры",
          "PostgreSQL и SQLAlchemy 2.0, миграции Alembic",
          "тесты API на pytest, CI, Docker и деплой",
          "аутентификация: пароли, JWT, refresh-токены",
        ],
        provider: { "@type": "Person", name: "Алексей Ложкин", url: "https://github.com/aleksey-s-lozhkin" },
        hasCourseInstance: {
          "@type": "CourseInstance",
          courseMode: "online",
          courseWorkload: "PT40M",
          name: "62 дня по 30–40 минут урока",
        },
      },
      {
        "@type": "WebSite",
        name: "Не жди — FastAPI",
        url: BASE,
        inLanguage: "ru",
      },
    ],
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>\n`;
}

const ANALYTICS = `<!-- analytics:start -->
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CF_TOKEN}"}'></script>
<!-- analytics:end -->
`;

function replaceOrInsert(html, block, startMark, endMark, before) {
  const re = new RegExp(`${startMark}[\\s\\S]*?${endMark}\\n?`, "i");
  if (re.test(html)) return html.replace(re, block);
  return html.replace(before, block + before);
}

let updated = 0;
for (const page of pages) {
  const file = path.join(SITE, page.file);
  if (!fs.existsSync(file)) {
    console.warn(`⚠ ${page.file}: файла нет, пропускаю`);
    continue;
  }
  let html = fs.readFileSync(file, "utf8");
  const before = html;
  html = replaceOrInsert(html, seoBlock(page.file), "<!-- seo:start -->", "<!-- seo:end -->", "</head>");
  if (page.file === "index.html") {
    if (!html.includes('type="application/ld+json"')) html = html.replace("</head>", jsonLd() + "</head>");
  }
  html = replaceOrInsert(html, ANALYTICS, "<!-- analytics:start -->", "<!-- analytics:end -->", "</body>");
  if (html !== before) {
    fs.writeFileSync(file, html);
    updated++;
  }
}

/* 404: не индексировать */
const notFound = path.join(SITE, "404.html");
if (fs.existsSync(notFound)) {
  let html = fs.readFileSync(notFound, "utf8");
  if (!/<meta\s+name="robots"/i.test(html)) {
    html = html.replace("</head>", '<meta name="robots" content="noindex">\n</head>');
    fs.writeFileSync(notFound, html);
    updated++;
  }
}

/* robots.txt и sitemap.xml */
const robots = `User-agent: *
Allow: /

Sitemap: ${BASE}sitemap.xml
`;
fs.writeFileSync(path.join(SITE, "robots.txt"), robots);

const urls = pages
  .map(
    (p) => `  <url>
    <loc>${pageUrl(p.file)}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
  )
  .join("\n");
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
fs.writeFileSync(path.join(SITE, "sitemap.xml"), sitemap);

console.log(`✓ SEO: страниц ${pages.length}, обновлено файлов ${updated}, sitemap ${path.basename(SITE)}/sitemap.xml, robots.txt`);
