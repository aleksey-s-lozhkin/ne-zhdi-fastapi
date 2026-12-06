# «Полка»: канон для части V (дни 37–45) — настоящая асинхронность

Продолжение `_plan/06-palka-spec-4.md`. К дню 37 «Полка v2» живёт на PostgreSQL:
FastAPI + Pydantic + `LinkRepo` на `AsyncSession`, миграции Alembic, тесты.

## Что уже есть к дню 37

- API: `GET /health`, `GET /links` (`tag`, `q`, `limit`, `offset`), `GET /links/{link_id}`,
  `POST /links` (201), `PATCH /links/{link_id}`, `DELETE /links/{link_id}` (204).
- Схемы `LinkCreate`, `LinkUpdate`, `LinkRead`; таблицы `links`, `tags`, `link_tags`; Alembic.
- `app/db.py` (engine, `async_sessionmaker`, `get_session`), `app/orm.py` (`LinkRow`, `TagRow`),
  `app/repo.py` (`LinkRepo.all/get/add/update/delete`), `app/deps.py`, `app/settings.py`.

## Что добавляется в части V (имена фиксированы)

```
app/http.py      # один AsyncClient на приложение + таймауты/ретраи
app/meta.py      # fetch_meta(url) -> Meta(title, description, favicon)
app/tasks.py     # фоновая дозагрузка метаданных (BackgroundTasks)
app/worker.py    # arq: очередь Redis, задачи process_link, Settings
app/cache.py     # Redis-кэш: get/set/invalidate, TTL
app/limits.py    # rate limit и идемпотентность
app/events.py    # SSE и WebSocket
app/media.py     # файлы: загрузка/отдача, лимиты, стриминг
alembic/versions/  # + миграции новых полей
```

Новые поля/таблицы (миграцией!):
- `links.favicon_url text null`, `links.og_image_url text null`, `links.meta_status text not null default 'pending'`
  (`pending` → `ready` | `failed`), `links.updated_at timestamptz`.
- `link_idempotency(key text primary key, link_id int, created_at timestamptz)` — день 41.
- Файлы — на диск в `polka/media/` (папка вне git), путь в `links.og_image_url` или отдельная таблица `media`.

Новые эндпоинты (старые не меняем):

| Метод и путь | Смысл | День |
|---|---|---|
| `POST /links/{link_id}/refresh` | перезагрузить метаданные (в фоне или в очереди) | 37–39 |
| `GET /links/{link_id}/preview` | SSE: статус обработки ссылки (`pending/ready/failed`) | 42 |
| `WS /ws/links` | WebSocket: события обработки ссылок | 43 |
| `POST /media` | загрузка картинки (multipart, лимит размера) | 44 |
| `GET /media/{name}` | отдача файла (ETag, Content-Type, стриминг) | 44 |
| `GET /links/{link_id}/favicon` | фавиконка ссылки (прокси/кэш) — по желанию | 44 |

## Среда (проверено на Python 3.15.2)

- Redis 8.6.0 (`/opt/homebrew/bin/redis-server`, `redis-cli`); для проверок — одноразовый:
  ```bash
  redis-server --port 6390 --save '' --appendonly no --daemonize yes
  redis-cli -p 6390 ping          # PONG
  redis-cli -p 6390 shutdown nosave
  ```
  `REDIS_URL=redis://127.0.0.1:6390/0`
- Пакеты: `httpx 0.29.0`, `redis 5.3.1`, `arq 0.28.0`, `fakeredis` (запасной вариант для тестов),
  `python-multipart` (для загрузки файлов), `websockets` (из uvicorn[standard]).
- Postgres — как в части IV: одноразовый кластер в `/tmp` на порту 5544.
- FastAPI 0.165.0, uvicorn 0.55.0, SQLAlchemy 2.1.9, asyncpg 0.32.0, Alembic 1.20.1.

## Смысловые требования части V

- **37**: `httpx.AsyncClient` один на приложение (lifespan), `Timeout`, `retry` (tenacity или ручной),
  обработка `HTTPStatusError`/`RequestError`, предохранитель (простой circuit breaker), замеры
  «сколько стоит один refresh с таймаутом 2 с».
- **38**: `BackgroundTasks` — почему после ответа, что нельзя в нём делать (длинные задачи,
  потеря при рестарте), `meta_status`; реальный сценарий «POST → сразу 201 с pending → через N секунд ready».
- **39**: очередь Redis + `arq`: worker, `enqueue_job`, почему worker отдельный процесс, что будет
  при падении, `max_tries`, дедупликация; сравнение с BackgroundTasks по надёжности.
- **40**: кэш: `GET /links` кэшируется в Redis с TTL, инвалидация при POST/PATCH/DELETE; HTTP-кэш:
  `ETag`/`If-None-Match` → 304, `Cache-Control`.
- **41**: rate limiting (скользящее окно/токен-бакет на Redis), 429 + `Retry-After`; идемпотентность
  `Idempotency-Key` → повторный POST не создаёт дубль.
- **42**: SSE: `text/event-stream`, `yield`-генератор, отключение клиента, `retry:`; реальный поток
  статусов `pending → ready`.
- **43**: WebSocket: `@app.websocket("/ws/links")`, broadcast, отличие от SSE (двусторонность), замеры
  «доставили 3 события за 0.1 с».
- **44**: файлы: `UploadFile`, лимит размера (chunking), `Content-Type`, отдача `FileResponse`/`StreamingResponse`,
  ETag для картинки, защита от path traversal.
- **45**: сборка №5 «Полка v3»: фоновые задачи + кэш + SSE, тесты на фоновые сценарии, коммит, отчёт;
  затем Петля №4 (вопросы, карточки, ретро) — по образцу дня 36.

## Что нельзя

- Не менять существующие пути и схемы; только добавлять.
- Не вводить аутентификацию (часть VI) и Docker (часть VII).
- Redis — обязательный компонент; не заменять «словарём в памяти» в основном решении (только для тестов).
