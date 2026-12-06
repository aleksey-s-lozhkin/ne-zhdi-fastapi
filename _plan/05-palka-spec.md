# «Полка»: канон проекта для части III (дни 15–25)

Единый контракт для авторов частей III–IV. Если страница ему противоречит — права страница, но
поправь канон и скажи Lead. Всё, что ниже — состояние проекта **к концу каждого дня**.

## Что уже есть к дню 15

- `polka/` — папка проекта, git, venv, ruff (день 2).
- `polka/scan.py` — синхронный сканер ссылок, `polka/scan_async.py` — версия на httpx + gather + Semaphore (дни 5, 13).
- `polka/urls.txt`, `polka/samples/`, `polka/notes/` — как раньше.
- FastAPI ещё нет: дни 15–25 его вводят.

## Итоговая структура к дню 25

```
polka/
  app/
    __init__.py
    main.py            # создаёт app, подключает роутеры, middleware, обработчики
    models.py          # Pydantic-схемы (LinkCreate, LinkUpdate?, LinkRead)
    repo.py            # LinkRepo — CRUD в памяти
    deps.py            # get_repo, get_settings
    settings.py        # Settings через pydantic-settings, .env
    middleware.py      # request-id, время запроса, логирование
    routers/
      __init__.py
      links.py         # /links — CRUD
      health.py        # /health
  tests/test_links.py  # первые проверки через TestClient (день 24)
  notes/
  samples/
  scan.py
  scan_async.py
  urls.txt
  pyproject.toml       # ruff; зависимости после `pip freeze` — свободно
  .env                 # не в git
  .gitignore
```

## Модель данных «Полки» (не менять самовольно)

```python
class Link(Base):            # в части III — in-memory dict/list, не ORM
    id: int
    url: str                 # в схемах — HttpUrl
    title: str
    description: str | None
    tags: list[str]
    is_public: bool
    created_at: datetime
```

Схемы (имена фиксированы):
- `LinkCreate` — `url`, `title`, `description: str | None = None`, `tags: list[str] = []`, `is_public: bool = False`.
- `LinkUpdate` — все поля optional (PATCH), появляется в дне 24.
- `LinkRead` — всё, что отдаём наружу: `id`, `url` (str), `title`, `description`, `tags`, `is_public`, `created_at`.

## API репозитория (фиксировано — используют дни 17–25)

```python
class LinkRepo:
    def all(self, tag: str | None = None, limit: int = 10, offset: int = 0) -> list[Link]: ...
    def get(self, link_id: int) -> Link | None: ...
    def add(self, payload: LinkCreate) -> Link: ...
    def update(self, link_id: int, patch: LinkUpdate) -> Link | None: ...
    def delete(self, link_id: int) -> bool: ...
```

Файл `app/repo.py`, класс `LinkRepo`. Один экземпляр на приложение (в `lifespan`) — доступ через `Depends(get_repo)`.

## Эндпоинты (фиксированы, менять нельзя)

| Метод и путь | Смысл | Когда появляется |
|---|---|---|
| `GET /health` | `{"status": "ok"}` | 15 |
| `GET /` | `{"service": "polka", "docs": "/docs"}` | 15 |
| `GET /links` | список; параметры `tag: str \| None`, `limit: int = 10`, `offset: int = 0` | 16 |
| `GET /links/{link_id}` | одна ссылка, 404 если нет | 16 |
| `POST /links` | создать; тело JSON | 16 (dict) / 17 (Pydantic) |
| `PATCH /links/{link_id}` | частично обновить | 24 |
| `DELETE /links/{link_id}` | удалить; 204 | 24 |

Коды: `200` ок, `201` создано, `204` удалено, `404` нет ссылки, `422` валидация, `405` не тот метод.

## Соглашения по коду

- Python 3.12+ синтаксис: `str | None`, `list[str]`, `dict[str, int]`; `from __future__ import annotations` не нужен.
- Запуск: `uvicorn app.main:app --reload` из `polka/` (или `python -m uvicorn ...`).
- Проверки руками: `curl`, `/docs`, затем `httpx`/`TestClient`.
- Термины: «эндпоинт/обработчик», «схема Pydantic», «зависимость», «репозиторий», «слой».
- В тексте называй файлы одинаково с этой таблицей; в лабораториях показывай реальные ответы `/docs`/`curl`.

## Что нельзя делать

- Не тащить SQLAlchemy/БД раньше дня 26 — в части III данные в памяти.
- Не вводить pytest раньше дня 24 (там — первые проверки `TestClient`, полноценно pytest — часть VII).
- Не менять имена эндпоинтов и схем: часть IV будет их использовать.
