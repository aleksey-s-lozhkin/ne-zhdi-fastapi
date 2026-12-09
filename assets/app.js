/* Поведение страниц курса «Не жди». Зависит от assets/course.js и assets/highlight.js. */
(function () {
  "use strict";

  const C = window.COURSE;
  const body = document.body;
  const pageId = body.dataset.page || "";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
    },
  };

  const days = C ? C.parts.reduce((acc, p) => acc.concat(p.daysList.map((d) => Object.assign({ part: p }, d))), []) : [];
  const readyDays = days.filter((d) => d.ready);
  const current = days.find((d) => d.id === pageId) || (C ? C.extra.find((e) => e.id === pageId) : null);
  const doneMap = store.get("nz:done", {});

  /* ---------- Прогресс курса ---------- */
  function doneCount() { return days.filter((d) => doneMap[d.id]).length; }

  function paintProgress() {
    $$("[data-progress-num]").forEach((el) => { el.textContent = doneCount(); });
    $$(".course-progress__bar span").forEach((el) => {
      el.style.width = ((doneCount() / days.length) * 100).toFixed(1) + "%";
    });
    $$(".daychip").forEach((chip) => {
      chip.classList.toggle("is-done", !!doneMap[chip.dataset.day]);
    });
  }

  /* ---------- Точки частей в шапке ---------- */
  function buildDots() {
    const box = $("#dots");
    if (!box || !C) return;
    box.innerHTML = C.parts
      .map((p) => {
        const isCurrent = current && current.part && current.part.id === p.id;
        const first = p.daysList.find((d) => d.ready) || p.daysList[0];
        return `<a class="dot${isCurrent ? " is-current" : ""}" data-color="${p.color}"` +
          ` href="${first.file}" title="Часть ${p.num}. ${p.title}" aria-label="Часть ${p.num}. ${p.title}">${p.num}</a>`;
      })
      .join("");
  }

  /* ---------- Шторка «все дни» ---------- */
  function buildDrawer() {
    const panel = $("#drawerList");
    if (!panel || !C) return;
    panel.innerHTML = C.parts
      .map((p) => {
        const items = p.daysList
          .map((d) => {
            const cls = "drawer__list-item" + (d.id === pageId ? " is-current" : "") + (d.ready ? "" : " is-soon");
            const tag = d.kind === "build" ? '<span class="drawer__tag drawer__tag--build">сборка</span>'
              : d.kind === "loop" ? '<span class="drawer__tag">петля</span>'
              : doneMap[d.id] ? '<span class="drawer__tag">✓</span>' : "";
            const label = d.ready ? `<a class="${cls}" href="${d.file}">` : `<span class="${cls}">`;
            const close = d.ready ? "</a>" : "</span>";
            return `<li>${label}<span class="drawer__num">${stdDay(d.day)}</span><span>${d.title}</span>${tag}${close}</li>`;
          })
          .join("");
        return `<div class="drawer__part">Часть ${p.num}. ${p.title}</div><ul class="drawer__list">${items}</ul>`;
      })
      .join("") +
      `<div class="drawer__part">Ещё</div><ul class="drawer__list">` +
      C.extra.map((e) => `<li><a class="${e.id === pageId ? "is-current" : ""}" href="${e.file}"><span class="drawer__num">📄</span><span>${e.title}</span><span class="drawer__tag">${e.short}</span></a></li>`).join("") +
      `</ul>`;
  }

  function stdDay(n) { return n < 10 ? "0" + n : String(n); }

  function setupDrawer() {
    const drawer = $("#drawer");
    const btn = $("#drawerBtn");
    if (!drawer || !btn) return;
    const open = () => { drawer.hidden = false; document.body.classList.add("drawer-open"); };
    const close = () => { drawer.hidden = true; document.body.classList.remove("drawer-open"); };
    btn.addEventListener("click", open);
    $$("[data-drawer-close]", drawer).forEach((el) => el.addEventListener("click", close));
    drawer.addEventListener("click", (e) => { if (e.target === drawer) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !drawer.hidden) close(); });
  }

  /* ---------- «Продолжить» на обложке ---------- */
  function buildContinue() {
    const box = $("#continue");
    if (!box) return;
    const last = store.get("nz:last", null);
    if (!last || last.id === "index") { box.hidden = true; return; }
    box.hidden = false;
    box.href = last.file;
    box.innerHTML = `<span class="continue-card__emoji" aria-hidden="true">${last.emoji || "📖"}</span>
      <span class="continue-card__text">Продолжить<b>День ${last.day} · ${last.title}</b></span>
      <span class="continue-card__go" aria-hidden="true">→</span>`;
  }

  /* ---------- Переходы «назад / дальше» ---------- */
  function buildPager() {
    const nav = $("#pager");
    if (!nav || !current || !current.day) return;
    if (document.body.dataset.nopager) { nav.remove(); return; }
    const i = days.findIndex((d) => d.id === current.id);
    const prev = days[i - 1];
    const next = days[i + 1];
    const link = (d, dir) => d.ready
      ? `<a class="pager__link${dir === "next" ? " pager__link--next" : ""}" href="${d.file}">
           <div class="pager__dir">${dir === "next" ? "Дальше →" : "← Назад"}</div>
           <div class="pager__title">${d.emoji} День ${d.day}. ${d.title}</div></a>`
      : `<span class="pager__link${dir === "next" ? " pager__link--next" : ""} pager__link--soon">
           <div class="pager__dir">${dir === "next" ? "Дальше →" : "← Назад"}</div>
           <div class="pager__title">${d ? "День " + d.day + " · скоро" : ""}</div></span>`;
    nav.innerHTML = (prev ? link(prev, "prev") : '<span class="pager__link pager__link--empty"></span>') +
      (next ? link(next, "next") : '<span class="pager__link pager__link--empty"></span>');
    nav.hidden = false;
  }

  /* ---------- «День пройден» ---------- */
  function setupDone() {
    const btn = $("#doneBtn");
    if (!btn || !current) return;
    const id = current.id;
    const paint = () => {
      const isDone = !!doneMap[id];
      btn.classList.toggle("is-done", isDone);
      btn.textContent = isDone ? "✓ День отмечен — снять" : "✓ Отметить день пройденным";
    };
    paint();
    btn.addEventListener("click", () => {
      if (doneMap[id]) delete doneMap[id]; else doneMap[id] = true;
      store.set("nz:done", doneMap);
      paint();
      paintProgress();
    });
  }

  /* ---------- Прогресс чтения ---------- */
  function readingProgress() {
    const bar = $("#reading");
    if (!bar) return;
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    bar.style.width = (max > 0 ? Math.min(100, (doc.scrollTop / max) * 100) : 0).toFixed(1) + "%";
  }

  /* ---------- Запоминаем последнюю страницу ---------- */
  if (current && current.day) {
    store.set("nz:last", { id: current.id, file: current.file, day: current.day, title: current.title, emoji: current.emoji });
  }

  /* ---------- Копирование кода ---------- */
  function setupCopy() {
    $$(".copy:not([data-print])").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const card = btn.closest(".codecard");
        const code = card && card.querySelector("pre code");
        if (!code) return;
        const text = code.dataset.raw || code.textContent;
        try { await navigator.clipboard.writeText(text); }
        catch (e) {
          const ta = document.createElement("textarea");
          ta.value = text; document.body.appendChild(ta); ta.select();
          document.execCommand("copy"); ta.remove();
        }
        const old = btn.textContent;
        btn.textContent = "Скопировано ✓";
        btn.classList.add("is-done");
        setTimeout(() => { btn.textContent = old; btn.classList.remove("is-done"); }, 1800);
      });
    });
  }

  /* ---------- Квиз ---------- */
  function setupQuiz() {
    $$(".quiz").forEach((quiz) => {
      const answer = (quiz.dataset.answer || "").toLowerCase();
      const why = quiz.querySelector(".quiz__why");
      quiz.querySelectorAll(".quiz__opt").forEach((opt) => {
        opt.addEventListener("click", () => {
          const chosen = (opt.dataset.opt || "").toLowerCase();
          const correct = quiz.querySelector(`.quiz__opt[data-opt="${answer}"]`);
          quiz.querySelectorAll(".quiz__opt").forEach((o) => {
            o.disabled = true;
            if (o === correct) o.classList.add("is-correct");
            if (o === opt && chosen !== answer) o.classList.add("is-wrong");
          });
          if (why) {
            why.hidden = false;
            if (!why.dataset.base) why.dataset.base = why.innerHTML;
            why.innerHTML = `<b>${chosen === answer ? "✅ Верно. " : "❌ Не совсем. "}</b>${why.dataset.base}`;
          }
        });
      });
    });
  }

  /* ---------- Чек-листы ---------- */
  function setupChecks() {
    const key = "nz:checks:" + (pageId || "page");
    const saved = store.get(key, {});
    $$("input[data-check]").forEach((input) => {
      const id = input.dataset.check;
      if (saved[id]) input.checked = true;
      input.addEventListener("change", () => {
        const state = store.get(key, {});
        state[id] = input.checked;
        store.set(key, state);
      });
    });
  }

  /* ---------- Схемы на телефоне: прокрутка вместо сжатия ---------- */
  function setupMaps() {
    $$("figure.art img[src*='assets/maps/']").forEach((img) => {
      const fig = img.closest("figure.art");
      if (fig) fig.classList.add("art--map");
    });
  }

  /* ---------- Подсказка «листается вбок» у широких таблиц ---------- */
  /* Таблицы не ломаем и не сжимаем: если не влезает — scroll + честная подпись.
     Работает и на телефоне, и на узком десктопе. */
  function setupTables() {
    const wraps = $$(".table-wrap");
    if (!wraps.length) return;
    const sync = () => {
      wraps.forEach((wrap) => {
        const table = wrap.querySelector("table");
        if (!table) return;
        const needs = table.getBoundingClientRect().width - wrap.clientWidth > 4;
        const hint = wrap.querySelector(".table-hint");
        if (needs && !hint) {
          const span = document.createElement("span");
          span.className = "table-hint";
          span.textContent = "листается вбок →";
          wrap.prepend(span);
        } else if (!needs && hint) {
          hint.remove();
        }
      });
    };
    sync();
    let timer;
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(sync, 150);
    });
    window.addEventListener("beforeprint", () => {
      $$(".table-hint").forEach((el) => el.remove());
    });
  }

  /* ---------- Подсказка «листается вбок» у длинных код-блоков ---------- */
  function setupCodeHints() {
    const cards = $$(".codecard");
    if (!cards.length) return;
    const sync = () => {
      cards.forEach((card) => {
        const pre = card.querySelector("pre");
        const bar = card.querySelector(".codecard__bar");
        if (!pre || !bar) return;
        const needs = pre.scrollWidth - pre.clientWidth > 4;
        const hint = bar.querySelector(".code-hint");
        if (needs && !hint) {
          const span = document.createElement("span");
          span.className = "code-hint";
          span.textContent = "листается вбок →";
          bar.insertBefore(span, bar.querySelector(".copy"));
        } else if (!needs && hint) {
          hint.remove();
        }
      });
    };
    sync();
    let timer;
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(sync, 150);
    });
    window.addEventListener("beforeprint", () => {
      $$(".code-hint").forEach((el) => el.remove());
    });
  }

  /* ---------- Печать ---------- */
  function setupPrint() {
    $$("[data-print]").forEach((btn) => btn.addEventListener("click", () => window.print()));
  }

  /* ---------- Офлайн ---------- */
  function setupOffline() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  /* ---------- «Меньше движения» ---------- */
  /* GIF через CSS не остановить: подменяем на статичный webp. */
  function setupMotion() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const swap = (still) => {
      $$("img[src*='osya.gif']").forEach((img) => {
        if (still && !img.dataset.animated) {
          img.dataset.animated = "assets/img/osya.gif";
          img.src = "assets/img/osya-hero.webp";
        } else if (!still && img.dataset.animated) {
          img.src = img.dataset.animated;
          delete img.dataset.animated;
        }
      });
    };
    swap(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", (e) => swap(e.matches));
  }

  /* ---------- Запуск ---------- */
  function start() {
    buildDots();
    buildDrawer();
    setupDrawer();
    buildContinue();
    buildPager();
    setupDone();
    paintProgress();
    if (window.hl) {
      $$("pre code[class*='lang-']").forEach((el) => { el.dataset.raw = el.textContent; });
      window.hl.apply(document);
    }
    setupCopy();
    setupQuiz();
    setupChecks();
    setupMaps();
    setupTables();
    setupCodeHints();
    setupPrint();
    setupMotion();
    setupOffline();
    readingProgress();
    window.addEventListener("scroll", readingProgress, { passive: true });
    window.addEventListener("resize", readingProgress);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
