# Канон-решения после QA частей IV–VI

Дата: 6 декабря 2026. Отчёт-источник: `_plan/14-qa-part4-6.md` (3 блокера, 11 существенных).
Эти решения обязательны для правок дней 26–51: они убирают расхождения между днями,
когда «состояние проекта» на странице N не совпадает с кодом страницы N+1.

## 1. Транзакции и `get_session`

**Решение: коммитит тот, кто меняет данные, — обработчик или репозиторий. Зависимость
коммит не делает.**

```python
async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
```

- В дне 34 переписать объяснение: «граница транзакции там, где `commit`; зависимость
  закрывает сессию и откатывает при исключении». Убрать `async with session.begin()`
  из `get_session` и все выводы, которые на нём держались.
- Дни 37–51 используют `await session.commit()` в обработчике/репозитории — это
  становится нормой, а не нарушением. День 52 больше не «молча другая схема».
- Исключение: `refresh` после `commit` — допустим (`await session.refresh(row)` идёт
  в новой транзакции), ошибки дня 34 об этом больше не возникают.

## 2. Модель и миграции

**Канон DDL «Полки» по версиям:**

| Ревизия | Что создаёт | День |
|---|---|---|
| `0001_initial` | `links` (id, url `Text`, title `Text`, description `Text` null, is_public `Boolean` `server_default=text("false")`, created_at `timestamptz` `server_default=func.now()`), `tags`, `link_tags` | 33 |
| `0002_meta_fields` | `links.favicon_url` `Text` null, `links.og_image_url` `Text` null, `links.meta_status` `Text` `server_default='pending'`, `links.updated_at` `timestamptz` `server_default=func.now()` | 37 |
| `0003_link_idempotency` | таблица `link_idempotency` | 41 |
| `0004_users` | таблица `users` | 46 |
| `0005_refresh_tokens` | таблица `refresh_tokens` | 50 |

- День 30: модель `LinkRow` = поля `0001` (`Text`, `server_default=text("false")`), без
  `String(2048/120/500)`. День 33 печатает автогенерацию именно из этого состояния.
- День 37: сначала карточка «модель `LinkRow` + три поля и `updated_at`» + `alembic
  revision --autogenerate -m "meta fields"` → `0002_meta_fields`, `upgrade head`.
  Дни 38–44 вправе использовать `favicon_url`/`og_image_url`/`meta_status`/`updated_at`.
- День 45: никакой «detected added column» — только `alembic upgrade head` с чистой базы
  (0001→0003) и `alembic current`. Таблица `link_idempotency` уже создана в дне 41.
- День 46: модель `UserRow` + миграция `0004_users`. День 50: `refresh_tokens` — это
  `0005_refresh_tokens`, а не отдельная ревизия после сборки.
- День 51: `alembic current` = `0005 (head)`, автогенерация даёт «No changes detected».
- День 36: сохранить `lazy="raise"` (решение дня 31) и `server_default`; никакого отката.

## 3. Контракт `POST /links` и `LinkRepo`

**Создание — только JSON-тело `LinkCreate`** (`url`, `title`, `description`, `is_public`,
`tags`), ответ — `LinkRead`. Список `GET /links` с дня 40 отдаёт конверт `LinkPage`
(`items`, `total`, `limit`, `offset`; канон — `_plan/21-canon-pagination-ttl.md`),
query-параметры — только фильтры.

Репозиторий (канон, до первого использования):

```python
class LinkRepo:
    def __init__(self, session: AsyncSession) -> None: ...
    async def add(self, payload: LinkCreate, owner_id: int | None) -> LinkRow: ...
    async def all(self, tag=None, q=None, limit=10, offset=0) -> list[LinkRow]: ...
    async def all_owned(self, owner_id: int, tag=None, q=None, limit=10, offset=0) -> list[LinkRow]: ...
    async def get(self, link_id: int) -> LinkRow | None: ...
    async def get_visible(self, link_id: int, owner_id: int | None) -> LinkRow | None: ...
    async def update(self, row: LinkRow, data: LinkUpdate) -> LinkRow: ...
    async def delete(self, row: LinkRow) -> None: ...
```

- Дни 40 и 49: `POST /links` принимает `payload: LinkCreate`, зовёт `repo.add(payload, owner_id)`;
  `GET /links` в дне 40 возвращает `LinkPage`, а не три поля.
- День 40: `Cache-Control` ставится кодом, `If-None-Match` → `304` проверяется кодом;
  если в выводе есть заголовок — он должен быть в коде.

## 4. Конфиг

**`env_prefix="POLKA_"` (день 21) — единственный вид имён.** Все `.env`-примеры дней
27, 29, 33, 47, 48, 50 — с префиксом (`POLKA_DATABASE_URL`, `POLKA_SECRET_KEY`, …).

Поля `Settings`, которые появляются по ходу курса и должны быть показаны карточкой
«`app/settings.py`: + поля» в день, где впервые используются:

| Поле | Где появляется | Дефолт |
|---|---|---|
| `database_url` | 21 | — |
| `redis_url` | 38 | `redis://127.0.0.1:6390/0` |
| `secret_key: SecretStr` | 47 | — (`min_length=32`) |
| `access_token_ttl: int` | 47 | `1800` |
| `refresh_token_ttl: int` | 50 | `1209600` |
| `cookie_secure: bool` | 50 | `False` |
| `cache_enabled: bool` | 40 | `True` |

## 5. Ошибки и коды ответов (часть VI)

**Единый конверт «Полки» с дня 23:** `{"error": {"code", "message", "request_id"}}`.
`request_id` — 8 hex.

- 401 — нет токена / битый / просроченный: одинаковое тело, `code: "unauthorized"`.
- 403 — пользователь отключён (`is_active = False`): `code: "forbidden"`.
- 404 — чужой или несуществующий ресурс (IDOR не отличим от «нет такого»).
- Дни 48–50 обязаны показывать этот конверт (обработчики из дня 18/23 его уже дают),
  а не `{"detail": …}`. День 51 — тесты ровно на это.
- `get_current_user`: сначала проверка подписи/exp → 401, потом `is_active` → 403.

## 6. Мелкие решения

- День 32: переснять `EXPLAIN (ANALYZE, BUFFERS)` с настоящим выводом PostgreSQL 14
  (cost, actual time, Planning Time, Buffers, Sort Method).
- День 37: ретраить только `RequestError` и 5xx; 4xx не ретраить, вывод переснять.
- День 39: «arq хранит задания в памяти, пока живёт процесс; с AOF — и на диске».
  Redis-команды — БД 0, как `REDIS_URL`, либо оговорено. `course.js` day-39: убрать
  `celery` из `short`/`desc` (Celery в курсе не разбирается).
- День 41: решение — `limit=10`, window=10 (как в критериях и выводе).
- День 44: `MAX_BYTES` в middleware, `ext = path.suffix.lstrip(".")` в отдаче.
- Дни 41/42/50: вместо `python -m app.setup_db` — `alembic upgrade head` + `python seed.py`.
- День 45: идемпотентный повтор → 200 + `Idempotency-Replayed: true`; лимит — атомарный Lua.
- Дни 36/45/51: `git show --stat` — реальные числа из коммита, без «файлы через запятую».
- День 51: «Семьдесят строк diff» → реальное число.
- День 26: исправить утверждение о видимости незакоммиченной строки (своей сессии видна,
  другим — нет).
- День 28: определить `DefaultSession` и `count_rows()`.
- День 29: либо `WHERE` в коде, либо убрать из лога.
- День 30: `jsonable_encoder` «пропускает служебные `_sa_*`-атрибуты SQLAlchemy».
- День 33: реальный класс исключения SQLAlchemy (`sqlalchemy.exc.ProgrammingError`).
