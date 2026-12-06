#!/usr/bin/env node
/*
  Визуальный прогон страниц курса «Не жди» в настоящем браузере.

  Запуск:
    node tools/preview.cjs                  # десктоп 1280 + мобильный 390, все страницы
    node tools/preview.cjs --mobile         # только мобильный
    node tools/preview.cjs --desktop        # только десктоп
    node tools/preview.cjs --pages day-01,index
    node tools/preview.cjs --site <каталог> --out /tmp/nz-preview

  Что делает:
    • открывает каждую страницу из site/ через file:// (сервер не нужен);
    • снимает PNG целиком в /tmp/nz-preview (десктоп) и /tmp/nz-preview/*-mobile.png;
    • проверяет горизонтальное переполнение, загрузку картинок/шрифтов,
      ошибки консоли и упавшие запросы; показывает виновников переполнения.

  Код возврата:
    0 — проблем нет;
    1 — есть проблемы вёрстки/загрузки (список печатается);
    2 — запустить не удалось (нет site/, нет puppeteer/Chrome, страниц нет).

  Каталог site/ — зона Lead. Скрипт пишет только в /tmp/nz-preview.
*/
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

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
const OUT = path.resolve(arg("--out", "/tmp/nz-preview"));

const onlyMobile = process.argv.includes("--mobile");
const onlyDesktop = process.argv.includes("--desktop");
const MODES = onlyMobile && !onlyDesktop ? ["mobile"] : onlyDesktop && !onlyMobile ? ["desktop"] : ["desktop", "mobile"];

const SKIP_DIRS = new Set(["node_modules", ".git", "_drafts", "snippets"]);

/* ---------- puppeteer: лежит рядом с инструментами, не в этом репозитории ---------- */
function loadPuppeteer() {
  const guideTools = process.env.GUIDE_TOOLS || "/tmp/guide-tools";
  const npm = path.join(guideTools, "npm");
  const candidates = [
    process.env.PUPPETEER_PATH,
    path.join(npm, "node_modules", "puppeteer"),
    "puppeteer",
  ].filter(Boolean);

  let puppeteer = null;
  for (const c of candidates) {
    try {
      puppeteer = require(c);
      break;
    } catch {
      /* пробуем следующий */
    }
  }
  if (!puppeteer) {
    console.error(
      "Нет puppeteer. Ожидается в " + path.join(npm, "node_modules", "puppeteer") + "\n" +
        "Поставь его там (npm i puppeteer) или укажи GUIDE_TOOLS=/путь/к/guide-tools."
    );
    process.exit(2);
  }

  let chrome = process.env.CHROME_PATH || "";
  if (!chrome) {
    // ищем Chrome for Testing, который скачал puppeteer; версия в имени меняется
    for (const base of [path.join(npm, ".puppeteer", "chrome"), path.join(npm, "node_modules", ".puppeteer", "chrome")]) {
      if (!fs.existsSync(base)) continue;
      for (const dir of fs.readdirSync(base)) {
        for (const rel of [
          "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
          "chrome-linux64/chrome",
          "chrome-win64/chrome.exe",
        ]) {
          const full = path.join(base, dir, ...rel.split("/"));
          if (fs.existsSync(full)) {
            chrome = full;
            break;
          }
        }
        if (chrome) break;
      }
      if (chrome) break;
    }
  }
  return { puppeteer, chrome: chrome || undefined };
}

/* ---------- страницы сайта ---------- */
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
    } else if (e.isFile() && /\.html$/i.test(e.name) && !e.name.startsWith("_")) {
      out.push(full);
    }
  }
  return out;
}

const posix = (p) => p.split(path.sep).join("/");
const relSite = (f) => posix(path.relative(SITE, f));
// путь для печати: внутри репозитория — относительный, снаружи — полный
const labelPath = (f) => {
  const rel = path.relative(ROOT, f);
  return !rel || rel.startsWith("..") ? f : rel;
};

function listPages() {
  if (!fs.existsSync(SITE)) {
    console.error(`Нет каталога ${SITE_LABEL}/ — сайт ещё не собран.`);
    process.exit(2);
  }
  const pagesArg = arg("--pages", "");
  if (pagesArg) {
    return pagesArg
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.endsWith(".html") ? s : s + ".html"))
      .map((rel) => {
        const full = path.join(SITE, rel);
        if (!fs.existsSync(full)) {
          console.error(`Страницы ${SITE_LABEL}/${rel} нет.`);
          process.exit(2);
        }
        return full;
      });
  }
  const all = walk(SITE).sort((a, b) => {
    const ra = relSite(a);
    const rb = relSite(b);
    if (ra === "index.html") return -1;
    if (rb === "index.html") return 1;
    return ra.localeCompare(rb);
  });
  if (!all.length) {
    console.error(`${SITE_LABEL}/: страниц нет — снимать нечего.`);
    process.exit(2);
  }
  return all;
}

/* ---------- прогон одной страницы ---------- */
async function checkPage(page, full, mode) {
  const rel = relSite(full);
  const problems = [];
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  const onConsole = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  };
  const onPageError = (e) => pageErrors.push(e.message);
  const onRequestFailed = (req) => {
    // реклама и внешние трекеры нам не интересны: сайт должен быть локальным
    if (!/^(file|data|blob):/i.test(req.url())) return;
    failedRequests.push(`${req.url().replace("file://" + SITE + "/", "")} (${req.failure() && req.failure().errorText})`);
  };

  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);

  try {
    await page.goto("file://" + full, { waitUntil: "load", timeout: 30000 });
    // дождаться картинок и шрифтов: ленивые грузим принудительно
    await page.evaluate(async () => {
      document.querySelectorAll("img").forEach((img) => {
        img.loading = "eager";
        img.decoding = "sync";
      });
      await Promise.all(
        [...document.images].map((img) =>
          img.complete
            ? null
            : new Promise((resolve) => {
                img.addEventListener("load", resolve, { once: true });
                img.addEventListener("error", resolve, { once: true });
                setTimeout(resolve, 5000);
              })
        )
      );
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 200));
      // сайт включает html { scroll-behavior: smooth } — иначе скриншот снимается
      // в середине анимации прокрутки и sticky-шапка оказывается посреди страницы
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 300));
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 300));
      if (window.scrollY !== 0) {
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }
      await new Promise((r) => setTimeout(r, 150));
    });

    const metrics = await page.evaluate(async () => {
      const doc = document.documentElement;
      const viewport = doc.clientWidth;
      const overflowers = [];
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.right > viewport + 1) {
          overflowers.push({
            tag: el.tagName.toLowerCase(),
            cls: (el.getAttribute("class") || "").slice(0, 60),
            right: Math.round(r.right),
          });
        }
      }
      overflowers.sort((a, b) => b.right - a.right);
      const broken = [...document.images]
        .filter((img) => img.getAttribute("src") && img.complete && img.naturalWidth === 0)
        .map((img) => img.getAttribute("src"));

      // шрифты: принудительно грузим каждый @font-face — так видно реальную ошибку,
      // а не промежуточный document.fonts.status === "loading"
      const fontFailed = [];
      if (document.fonts) {
        await document.fonts.ready;
        await Promise.all(
          [...document.fonts].map(async (face) => {
            try {
              await face.load();
            } catch {
              fontFailed.push(face.family + " " + face.style + " " + face.weight);
            }
          })
        );
      }
      // структура: шапка, шторка и карта рисуются из course.js — проверяем,
      // что встроенный скрипт не обогнал загрузку данных (ловилось в roadmap)
      const C = window.COURSE;
      const hasBar = !!document.querySelector(".lessonbar");
      const structure = !hasBar ? null : {
        dots: document.querySelectorAll("#dots .dot").length,
        drawer: document.querySelectorAll("#drawerList li").length,
        parts: document.querySelectorAll("#roadmap .part").length,
        chips: document.querySelectorAll("#roadmap .daychip").length,
        partsExpected: C ? C.parts.length : -1,
        chipsExpected: C ? C.parts.reduce((n, p) => n + p.daysList.length, 0) : -1,
        hasRoadmap: !!document.getElementById("roadmap"),
      };
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        height: doc.scrollHeight,
        broken,
        overflowers: overflowers.slice(0, 3),
        fontFailed,
        structure,
      };
    });

    const base = rel.replace(/\.html$/i, "");
    const suffix = mode === "mobile" ? "-mobile" : "";
    const shot = path.join(OUT, base + suffix + ".png");
    fs.mkdirSync(path.dirname(shot), { recursive: true });
    await page.screenshot({ path: shot, fullPage: true });

    const vp = mode === "mobile" ? "390" : "1280";
    let flag = "ok";
    if (metrics.scrollWidth > metrics.clientWidth + 1) {
      flag = `⚠ переполнение: ${metrics.scrollWidth} > ${metrics.clientWidth}`;
      const who = metrics.overflowers.length
        ? " — шире всех: " + metrics.overflowers.map((o) => `<${o.tag} class="${o.cls || "—"}"> до ${o.right}px`).join(", ")
        : "";
      problems.push(`${rel} [${vp}px]: горизонтальный скролл${who}`);
    }
    if (metrics.broken.length) {
      problems.push(`${rel} [${vp}px]: картинки не загрузились: ${metrics.broken.join(", ")}`);
    }
    // Страницы без шапки курса (404) намеренно без точек и шторки — их не проверяем.
    const st = metrics.structure;
    if (st) {
      if (st.dots !== st.partsExpected) {
        problems.push(`${rel} [${vp}px]: точек частей ${st.dots}, а частей в course.js ${st.partsExpected}`);
      }
      if (st.drawer === 0) problems.push(`${rel} [${vp}px]: шторка «Все дни» пустая`);
      if (st.hasRoadmap && st.chipsExpected > 0 && st.chips !== st.chipsExpected) {
        problems.push(`${rel} [${vp}px]: дней на карте ${st.chips}, а в course.js ${st.chipsExpected}`);
      }
    }
    if (metrics.fontFailed.length) {
      problems.push(`${rel} [${vp}px]: не загрузились шрифты: ${[...new Set(metrics.fontFailed)].join(", ")}`);
    }
    const allConsole = consoleErrors.map((e) => e.replace(/\s+/g, " ").slice(0, 200));
    if (allConsole.length) problems.push(`${rel} [${vp}px]: ошибки консоли: ${[...new Set(allConsole)].join(" | ")}`);
    if (pageErrors.length) problems.push(`${rel} [${vp}px]: JS упал: ${pageErrors.join(" | ")}`);
    if (failedRequests.length) problems.push(`${rel} [${vp}px]: не загрузилось: ${[...new Set(failedRequests)].join(", ")}`);

    console.log(
      `${rel}${mode === "mobile" ? " (моб.)" : ""}: ${metrics.height}px, ${flag}, ` +
        `картинок битых ${metrics.broken.length} → ${labelPath(shot)}`
    );
    return problems;
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("requestfailed", onRequestFailed);
  }
}

/* ---------- запуск браузера ---------- */
/*
  В обычной системе достаточно обычного запуска. Но в песочнице (DSH, CI, контейнер)
  Chrome может не получить доступ к своим sandbox-расширениям macOS и умереть
  с «GPU process isn't usable». Тогда повторяем запуск с --single-process:
  вёрстку и скриншоты это не портит, а браузер перестаёт плодить дочерние процессы.
*/
const BASE_ARGS = [
  "--no-sandbox",
  "--disable-gpu",
  "--disable-software-rasterizer",
  "--allow-file-access-from-files",
  "--font-render-hinting=none",
  "--disable-crash-reporter",
  "--disable-breakpad",
];

let fallbackProfile = null;

async function probe(puppeteer, chrome, args) {
  const browser = await puppeteer.launch({ headless: true, executablePath: chrome, args, timeout: 30000 });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 800, height: 600 });
    await page.evaluate(() => 1);
    await page.close();
    return browser;
  } catch (e) {
    try {
      await browser.close();
    } catch {
      /* браузер уже мог умереть */
    }
    throw e;
  }
}

async function launchBrowser(puppeteer, chrome) {
  // попытка 1: как на обычной машине
  try {
    return { browser: await probe(puppeteer, chrome, BASE_ARGS), mode: "обычный" };
  } catch (first) {
    // попытка 2: --single-process и свой профиль во временном каталоге
    fallbackProfile = fs.mkdtempSync(path.join(os.tmpdir(), "nz-preview-chrome-"));
    const args = [
      ...BASE_ARGS,
      "--single-process",
      "--disable-dev-shm-usage",
      "--user-data-dir=" + fallbackProfile,
      "--crash-dumps-dir=" + path.join(fallbackProfile, "crash"),
    ];
    console.log(
      "⚠ Chrome не запустился обычным способом (" + String(first.message).slice(0, 80) + "), " +
        "повторяю с --single-process"
    );
    try {
      return { browser: await probe(puppeteer, chrome, args), mode: "--single-process" };
    } catch (second) {
      console.error("Не удалось запустить Chrome: " + String(second.message).slice(0, 300));
      process.exit(2);
    }
  }
}

/* ---------- запуск ---------- */
async function main() {
  const pages = listPages();
  const { puppeteer, chrome } = loadPuppeteer();

  fs.mkdirSync(OUT, { recursive: true });

  const { browser, mode } = await launchBrowser(puppeteer, chrome);
  if (mode !== "обычный") console.log(`  (режим запуска Chrome: ${mode})`);

  const allProblems = [];
  try {
    const page = await browser.newPage();
    for (const mode of MODES) {
      await page.setViewport(
        mode === "mobile"
          ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
          : { width: 1280, height: 900, deviceScaleFactor: 1 }
      );
      for (const full of pages) {
        try {
          allProblems.push(...(await checkPage(page, full, mode)));
        } catch (e) {
          allProblems.push(`${relSite(full)} [${mode}]: не открылась — ${e.message}`);
        }
      }
    }
  } finally {
    try {
      await browser.close();
    } catch {
      /* --single-process иногда падает при выходе — скриншоты уже сохранены */
    }
    if (fallbackProfile) {
      try {
        fs.rmSync(fallbackProfile, { recursive: true, force: true });
      } catch {
        /* временный каталог не критичен */
      }
    }
  }

  if (allProblems.length) {
    console.log(`\n❌ Проблемы (${allProblems.length}):`);
    for (const p of [...new Set(allProblems)]) console.log("  • " + p);
    console.log(`\nСкриншоты: ${OUT}`);
    process.exit(1);
  }

  console.log(
    `\n✅ Чисто: ${pages.length} страниц × ${MODES.length} экран(а), без переполнения и битых картинок. Скриншоты: ${OUT}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
