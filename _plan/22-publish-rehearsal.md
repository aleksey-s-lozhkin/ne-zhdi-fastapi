# Репетиция публикации на GitHub Pages

Дата: 6 декабря 2026. Цель — проверить весь путь публикации, не трогая GitHub:
сборка «как на Pages», подкаталог проекта, относительные ссылки, PWA, 404.

## Что прогнали

1. Копия репозитория (`site/`, `tools/`, `README.md`, `.github/`) → отдельный
   git-репозиторий в `/tmp/pub-rehearsal`, `origin` — bare-репозиторий
   `/tmp/fake-origin.git` (имитация GitHub, чтобы `git push` был настоящим).
2. `tools/publish.sh --force "rehearsal: deploy"` — полный путь скрипта:
   `check.cjs` → orphan-ветка `gh-pages` во временном worktree → `.nojekyll` →
   force-push в `origin`. Прошло без ошибок.
3. Клон ветки `gh-pages` выложен как каталог `/tmp/pubroot/ne-zhdi-fastapi`
   (так GitHub Pages отдаёт проект: `https://<user>.github.io/ne-zhdi-fastapi/`)
   и поднят `python3 -m http.server` на `127.0.0.1:8920`.
4. Обход всех 66 страниц: каждая относительная ссылка `href/src` запрошена по сети
   под префиксом `/ne-zhdi-fastapi/`.

## Результаты

| Проверка | Результат |
|---|---|
| Страниц в публикации | 66 |
| Относительных ссылок/ассетов проверено | 33 уникальных — все 200 |
| Единственный «bad» | ложное срабатывание: в `roadmap.html` ссылка собирается в JS (`' + d.file + '`) |
| Внешние http(s)-ссылки в сайте | 0 (сайт офлайновый, как задумано) |
| `.nojekyll` | есть, 0 байт |
| `manifest.webmanifest` | 200, `start_url: "./index.html"`, `scope: "./"`, иконка SVG |
| `sw.js` | 200, 4434 байта; абсолютных путей `/ne-zhdi-fastapi` внутри нет |
| `404.html` | 200, 1854 байта |
| PWA под подкаталогом | SW scope = `http://127.0.0.1:8920/ne-zhdi-fastapi/`, активен; кэш 102 файла; офлайн `day-58.html` открывается с заголовком и своим CSS (`rgb(250, 245, 234)`) |

Размер публикации — 9.0 МБ, без `_plan/`, `tools/`, `README.md`: в `gh-pages` уходит
только `site/`.

## Что нужно от пользователя (по команде «публикуй»)

Всё остальное уже выяснено: `gh` установлен и авторизован как `aleksey-s-lozhkin`
(протокол ssh), глобальный git-identity задан (`@Alserloz`), репозитория
`aleksey-s-lozhkin/ne-zhdi-fastapi` на GitHub пока **нет**.

```bash
cd /Users/asl/Documents/Learning/ne-zhdi-fastapi
git init -b main
git add -A && git commit -m "init: курс «Не жди»"
gh repo create aleksey-s-lozhkin/ne-zhdi-fastapi --public --source . --push
tools/publish.sh "deploy: первый выпуск"     # ветка gh-pages
```

Затем в настройках репозитория: **Settings → Pages → Source: Deploy from a branch →
`gh-pages` / root**. Через минуту сайт: `https://aleksey-s-lozhkin.github.io/ne-zhdi-fastapi/`.
Дальше обновления — пуш в `main` (GitHub Actions `pages.yml` сам пересоберёт `gh-pages`)
или тот же `tools/publish.sh`.

## Замечания

- `publish.sh` требует origin, содержащий `ne-zhdi-fastapi`: при `--force` публикует
  и в другой origin (так и проверяли), без флага — остановится.
- Actions-workflow триггерится на push в `main` и запускает `tools/check.cjs` до
  публикации: красный job = сайт не уезжает, на Pages остаётся прошлая версия.
- В `gh-pages` нет `_plan/` и `tools/` — это осознанно: публикуется только сайт.
