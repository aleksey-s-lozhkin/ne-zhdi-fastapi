# «Полка»: канон для части IV (дни 26–36) — данные

Продолжение `_plan/05-palka-spec.md`. Часть III оставила «Полку v1»: FastAPI + Pydantic +
`LinkRepo` в памяти. Часть IV заменяет память на PostgreSQL, не меняя HTTP-контракт.

## Что уже есть к дню 26

```
polka/app/{main.py, models.py, repo.py, deps.py, settings.py, middleware.py, routers/{links.py,health.py}}
polka/tests/test_links.py
```
- API: `GET /health`, `GET /links` (`tag`, `limit=10`, `offset=0`), `GET /links/{link_id}` (404),
  `POST /links` (201), `PATCH /links/{link_id}`, `DELETE /links/{link_id}` (204).
- Схемы: `LinkCreate`, `LinkUpdate`, `LinkRead`; поля `id, url, title, description, tags, is_public, created_at`.
- `LinkRepo`: `all(tag=None, limit=10, offset=0)`, `get(link_id)`, `add(payload)`, `update(link_id, patch)`, `delete(link_id)`.
- Один экземпляр репозитория в `lifespan` → `app.state.repo` → `Depends(get_repo)`.

## Целевая структура к дню 36

```
polka/
  app/
    db.py          # engine, async_sessionmaker, Base, get_session (async)
    orm.py         # Base + класс LinkRow (таблица links) + association link_tags, TagRow
    models.py      # Pydantic-схемы (не меняются по смыслу)
    repo.py        # LinkRepo поверх AsyncSession, тот же интерфейс
    deps.py        # get_repo(request) -> LinkRepo(session); get_session
    settings.py    # + database_url
    ...
  alembic/
    env.py
    versions/
  alembic.ini
  .env             # DATABASE_URL=postgresql+asyncpg://postgres@127.0.0.1:5544/polka
```

Имена фиксированы: `app/db.py`, `app/orm.py`, классы `LinkRow`, `TagRow`, таблицы `links`, `tags`,
`link_tags`. Pydantic-схемы остаются в `app/models.py` и называются как раньше.

## Схема БД

```sql
-- links
id           serial primary key
url          text not null
title        text not null
description  text null
is_public    boolean not null default false
created_at   timestamptz not null default now()

-- tags
id    serial primary key
name  text not null unique

-- link_tags
link_id  int references links(id) on delete cascade
tag_id   int references tags(id) on delete cascade
primary key (link_id, tag_id)
```

`url` — уникальный индекс (`unique=True`), чтобы день 34 показал `IntegrityError` и обработку 409.

## Драйверы и версии (проверены на Python 3.15.2)

SQLAlchemy 2.1.9, Alembic 1.20.1, asyncpg 0.32.0, psycopg 3.3.9, FastAPI 0.165.0, uvicorn 0.55.0.

- День 28 (синхронная сессия) — `create_engine("postgresql+psycopg://...")`.
- Дни 29+ — `create_async_engine("postgresql+asyncpg://...")`, `AsyncSession`.
- `DATABASE_URL` берётся из настроек (`Settings.database_url`), в коде не хардкодится.

## Как поднять Postgres для проверок (одноразовый кластер в /tmp)

```bash
initdb -D /tmp/pg-nz -U postgres --auth=trust
pg_ctl -D /tmp/pg-nz -o "-p 5544 -k /tmp" -l /tmp/pg-nz.log start
createdb -h 127.0.0.1 -p 5544 -U postgres polka
# строка: postgresql+asyncpg://postgres@127.0.0.1:5544/polka
pg_ctl -D /tmp/pg-nz stop -m fast   # когда закончил
```
Порт 5544 (или свой 55xx) — не 5432, чтобы не мешать чужим серверам. В репозиторий курса
проектные файлы не кладём: только страницы.

## Смысловые требования части IV

- HTTP-контракт не меняется: после сборки №4 старые запросы и старые тесты проходят.
- Запросы — через SQLAlchemy 2.0-стиль: `select()`, `await session.execute(...)`, `scalars()`.
- Связи: `LinkRow.tags` — many-to-many через `link_tags`; наружу `LinkRead.tags: list[str]`.
- N+1 разбирается на дне 31 и лечится `selectinload`.
- День 32 — фильтры в SQL: `tag`, `limit/offset`, поиск `ILIKE`, сортировка; показать SQL в логе `echo=True`.
- День 33 — Alembic: `alembic init`, `env.py` под async (или sync-URL), `autogenerate`, `upgrade head`, `downgrade -1`.
- День 34 — транзакции: `async with session.begin()`, `flush`, `rollback`, `IntegrityError` → 409; атомарная вставка ссылки с тегами.
- День 35 — репозиторий поверх сессии: тот же `LinkRepo` API; `get_session` как зависимость; закрытие сессии; тесты с отдельной БД.
- День 36 (сборка) — переключить приложение на БД, миграция, зелёные тесты, коммит, отчёт «что изменилось».

## Что нельзя

- Не менять имена эндпоинтов/схем: часть V и VI на них опираются.
- Не тащить пользователей/аутентификацию (часть VI) и фоновые задачи (часть V).
- Не заменять Postgres на SQLite «для простоты»: курс про прод.
