# Схемы части II курса «Не жди»

Нарисованы руками в SVG (не нейросеть, не скриншоты), без внешних шрифтов и CDN.
Все — на прозрачном фоне, ширина viewBox 1000, текст настоящий (можно выделить и перевести), начертание — Inter / JetBrains Mono с запасными `sans-serif` / `monospace`. Минимальный кегль — 16 единиц viewBox: при показе 700–900 px остаётся читаемым.

## Файлы

Вводная схема (дни 1 и 4):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/http-cycle.svg` | 1000 × 440 | дни 1, 4 | один HTTP-обмен: клиент (браузер, curl, Python) шлёт `GET /links?limit=10 HTTP/1.1` с заголовками → сервер (`uvicorn` + FastAPI + БД) зовёт обработчик → ответ `200 OK` с JSON; нумерованные шаги 1–2–3 и вывод «каждый запрос независим» |

Схемы части II (дни 6–14):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/event-loop.svg` | 1000 × 740 | день 7 | петля: очередь готовых → взять колбэк → выполнить до `await` → приостановить → зарегистрировать в селекторе/таймере; «спим до таймера», событие вернуло колбэк в очередь |
| `site/assets/maps/tasks.svg` | 1000 × 740 | день 8 | путь задачи created → scheduled → running ⇄ suspended → done / cancelled; `gather` стартует всех сразу, а результаты отдаёт в порядке аргументов |
| `site/assets/maps/sync-vs-async.svg` | 1000 × 740 | дни 6, 13 | одна линейка времени: 5 запросов по 1 с последовательно = 5 с против одновременных ≈ 1 с |
| `site/assets/maps/blocking-loop.svg` | 1000 × 600 | день 10 | `time.sleep(1)` в `async def` залепил единственный поток (B и C стоят) и тот же сон через `asyncio.to_thread` — loop свободен |

Схемы части III (дни 15–25):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/request-path.svg` | 1000 × 720 | дни 15, 19, 23 | путь запроса: клиент → uvicorn (ASGI) → middleware-луковица → APIRouter → Depends → обработчик (`async def` в loop / `def` в threadpool) → response_model → ответ; где Pydantic-валидация и где ловятся ошибки |
| `site/assets/maps/pydantic-validation.svg` | 1000 × 720 | дни 17–18 | сырой JSON (dict) → валидация по типам, Field и вложенности → объект `LinkCreate`; ветка ошибки 422 с `loc`/`msg`/`type` |
| `site/assets/maps/palka-structure.svg` | 1000 × 720 | день 21 | слои «Полки»: `main.py` → `routers/` → `deps.py` → `repo.py` (в памяти) → `models.py`; какие импорты можно, какие нельзя (`repo` не знает про routers) |

Схемы части IV «Данные» (дни 26–36):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/db-layer.svg` | 1000 × 720 | дни 29, 35 | цепочка слоёв: HTTP-запрос → обработчик → `Depends(get_repo)` → `LinkRepo` → `AsyncSession` → engine с пулом → PostgreSQL; справа жизнь сессии `begin() → execute() → flush() → commit()` / `rollback()` и подписи «одна сессия на запрос», «сессия ≠ соединение» |
| `site/assets/maps/n-plus-one.svg` | 1000 × 720 | день 31 | слева lazy: 1 + N запросов (журнал SQL полосками), справа `selectinload`: 2 запроса; одинаковый результат, разная цена; как лечить |
| `site/assets/maps/migrations.svg` | 1000 × 720 | день 33 | `orm.py` → `alembic revision --autogenerate` → `versions/…py` (`upgrade()` / `downgrade()`) → review → `upgrade head` → схема БД; обратный ход `downgrade -1`; «в git только миграции» |

Схемы части V «Настоящая асинхронность» (дни 37–45):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/background-vs-queue.svg` | 1000 × 720 | дни 38–39 | слева `BackgroundTasks`: ответ 201 сразу, задача после ответа в том же процессе uvicorn, при рестарте теряется; справа очередь: `enqueue_job` в Redis, отдельный `arq worker`, повтор до `max_tries`; плашка «одна задача — два уровня надёжности» |
| `site/assets/maps/cache-cycle.svg` | 1000 × 720 | день 40 | серверный кэш: `GET /links` → `Redis: GET` → попадание (ответ из кэша) или промах → `SELECT` → ответ + `SET` с TTL; инвалидация при POST/PATCH/DELETE; справа HTTP-кэш: `ETag` → `If-None-Match` → `304` и `Cache-Control` |
| `site/assets/maps/sse-vs-ws.svg` | 1000 × 720 | дни 42–43 | слева SSE как обмен сообщениями: `GET /…/preview` → `text/event-stream`, события `data`/`id`/`retry`, обрыв и переподключение с `Last-Event-ID`; справа WebSocket: `Upgrade` → `101`, кадры в обе стороны, broadcast двум клиентам; внизу таблица «когда что» |

Схемы части VI «Аутентификация» (дни 46–51):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/login-flow.svg` | 1000 × 720 | дни 46–48 | слева вход: `POST /auth/token` (форма) → `SELECT … FROM users` → `password_hash.verify()` (argon2id) → `create_access_token` (JWT 15 мин) + refresh (sha256 в БД) → `Token`; справа каждый следующий запрос: `Authorization: Bearer` → `OAuth2PasswordBearer` → `decode + verify` → `get_current_user` → обработчик; внизу «что важно»: пароль не хранится, access 15 мин, один 401 на ошибку входа |
| `site/assets/maps/jwt-anatomy.svg` | 1000 × 720 | день 47 | токен из трёх частей через точку: base64url header (`alg`, `typ`), payload (`sub`, `exp`, `iat`), signature (`HMAC-SHA256(header.payload, SECRET_KEY)`); что проверяет сервер (подпись и `exp`); подмена `sub` → подпись не сходится → 401; `alg: none` / чужой alg — атака, поэтому `algorithms=["HS256"]` |
| `site/assets/maps/ownership.svg` | 1000 × 720 | дни 49, 51 | таблица `links` с `owner_id` (своя / чужая / публичная `is_public`); запрос чужого id: `WHERE id = 43 AND owner_id = 1` → 0 строк → 404; «403 рассказал бы лишнее» против «404 молчит» (IDOR); таблица 401 / 403 / 404 |
| `site/assets/maps/refresh-cycle.svg` | 1000 × 720 | день 50 | цикл обновления: запрос с истёкшим access → 401 (`WWW-Authenticate: Bearer`) → refresh из HttpOnly cookie → `POST /auth/refresh` (sha256 → `refresh_tokens`, `expires_at` и `revoked_at`) → ротация пары (access 15 мин + новый refresh) → повтор запроса → 200; ветка выхода (`POST /auth/logout` → `revoked_at` → повтор refresh 401); плашка «чего нельзя»: localStorage, вечный refresh, открытый вид в БД |

Схемы части VII «Качество и прод» (дни 52–58):

| файл | viewBox | для чего | что внутри |
|---|---|---|---|
| `site/assets/maps/test-pipeline.svg` | 1000 × 720 | дни 52–54 | путь теста: `httpx.AsyncClient` + `ASGITransport(app=app)` и `dependency_overrides[get_session]` → тестовая БД `polka_test` (фикстура, чистые данные) → покрытие `pytest --cov=app --cov-report=term-missing`; ниже четыре шага CI `ruff check .` → `mypy app` → `pytest -q` → `docker build` и плашка «локально те же команды» (`make lint`, `make test`, `docker build`) |
| `site/assets/maps/docker-layers.svg` | 1000 × 720 | дни 55–56 | multi-stage: `builder` на `python:3.15-slim` с компилятором и `pip wheel` → `COPY --from=builder /wheels` → тонкий `runtime` (`pip install --no-cache-dir`, `USER app`, `HEALTHCHECK`, `CMD uvicorn`, без `.env` и секретов); справа слои Dockerfile сверху вниз и что кэшируется; внизу compose: `caddy` + `app` + `db` + `redis`, тома `pgdata`/`redisdata`, стрелки `depends_on: condition: service_healthy` |
| `site/assets/maps/prod-topology.svg` | 1000 × 720 | дни 56–58 | клиент → Caddy (TLS, `reverse_proxy`, `--proxy-headers`) → `uvicorn --workers 2` (два event loop) → общие Postgres (`users, links`, том `pgdata`) и Redis (`кэш + очередь arq`), отдельный `arq worker`; справа наблюдаемость: `request_id`, `/metrics` (RPS, p95, 4xx/5xx); внизу graceful shutdown по SIGTERM: новые запросы не берём, активные доигрываем, код 0 |

Превью для проверки глазами — `art/maps/*.png` (1400 px, генерируются, в git можно не хранить).
PNG-превью не вставлять на страницы: на страницы идут SVG.

## Как вставить на страницу

```html
<figure class="art">
  <img src="assets/maps/event-loop.svg"
       alt="Схема event loop: очередь готовых, взять колбэк, выполнить до await, приостановить корутину, зарегистрировать в селекторе или таймере; если готовых нет — спим до таймера"
       width="1000" height="740" loading="lazy">
  <figcaption>Короткая подпись своими словами.</figcaption>
</figure>
```

`width` и `height` обязаны совпадать с таблицей выше — от них зависит место в вёрстке.
Заголовки внутри схем короткие («Event loop: один поток, который не ждёт»), поэтому `figcaption` лучше писать не повторяя их, а добавляя вывод.

Пример для схемы части IV:

```html
<figure class="art">
  <img src="assets/maps/db-layer.svg"
       alt="Схема слоя базы данных: HTTP-запрос, обработчик, Depends(get_repo), LinkRepo, AsyncSession, engine с пулом соединений и PostgreSQL; рядом жизненный цикл сессии begin, execute, flush, commit или rollback; одна сессия на запрос"
       width="1000" height="720" loading="lazy">
  <figcaption>По цепочке видно, где именно живёт сессия: она одна на запрос, а соединение с базой берётся из пула только на время работы.</figcaption>
</figure>
```

## Пересобрать превью

```bash
node art/maps/render.cjs              # все схемы, 1400 px
node art/maps/render.cjs tasks 900    # одну, 900 px → art/maps/tasks-900.png
```

Нужен `@resvg/resvg-js` в `/tmp/guide-tools/npm/node_modules` (путь можно задать через `RESVG_DIR`).

## Как править

- Схемы самодостаточные: каждая — один файл, правится вручную, сборки из частей нет.
- Палитра сайта: бумага `#faf5ea`, карточки `#fffdf7`, линии `#d8c9ad`, контур `#3d2b1f`, текст `#241d16` / `#7a6a58`, бирюза `#0f766e` / `#14b8a6`, оранжевый `#e3530f`, зелёный `#15803d`, красный `#be123c`.
- Цвета в схемах несут смысл: бирюза — работа/loop, оранжевый — ожидание/акцент, зелёный — «так надо», красный — «так нельзя». Меняя цвет, проверь, что смысл не рассыпался.
- После правки обязательно отрендерить PNG и посмотреть глазами: проверить, что текст не вылез за карточку и не наехал на соседний.
