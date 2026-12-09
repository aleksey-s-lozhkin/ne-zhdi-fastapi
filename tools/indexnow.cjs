#!/usr/bin/env node
/*
  Сообщает поисковикам (Bing, Yandex, Seznam — те, кто поддерживает IndexNow)
  обо всех URL из site/sitemap.xml. Запускать ПОСЛЕ публикации.

  Запуск: node tools/indexnow.cjs [--site <каталог>]
  Ключ — файл site/<key>.txt, его имя и содержимое должны совпадать.
*/
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = path.resolve(ROOT, (() => {
  const i = process.argv.indexOf("--site");
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : "site";
})());
const BASE = "https://aleksey-s-lozhkin.github.io/ne-zhdi-fastapi/";

const keyFile = fs.readdirSync(SITE).find((f) => /^[0-9a-f]{32}\.txt$/i.test(f));
if (!keyFile) {
  console.error("✗ нет файла site/<key>.txt — сначала сгенерируй ключ IndexNow");
  process.exit(1);
}
const key = keyFile.replace(/\.txt$/, "");
const xml = fs.readFileSync(path.join(SITE, "sitemap.xml"), "utf8");
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urls.length) {
  console.error("✗ в sitemap.xml нет URL");
  process.exit(1);
}

const body = {
  host: new URL(BASE).host,
  key,
  keyLocation: BASE + keyFile,
  urlList: urls,
};

(async () => {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  const text = (await res.text()).trim();
  console.log(`IndexNow: ${res.status} ${res.statusText}${text ? " — " + text : ""}; URL: ${urls.length}, keyLocation: ${body.keyLocation}`);
  if (![200, 202].includes(res.status)) process.exit(1);
})();
