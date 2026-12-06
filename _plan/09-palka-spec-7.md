# «Полка»: канон для части VII (дни 52–58) — качество и прод

Продолжение `_plan/08-palka-spec-6.md`. К дню 52 «Полка v4» умеет: пользователей и JWT,
свои закладки, фон/очередь/кэш/SSE/WS/файлы, 23 теста в ручном сценарии (`tools/tests.py`),
ruff. Тестов на pytest пока нет, Docker и деплоя нет.

## Что добавляется (имена фиксированы)

```
tests/conftest.py        # фикстуры: engine, session, client, user, auth_headers
tests/test_links.py      # CRUD и права
tests/test_auth.py       # регистрация/вход/refresh
tests/test_background.py # фон и очередь (без реального воркера — monkeypatch)
tests/factories.py       # фабрики данных (make_user, make_link)
app/errors.py            # общий обработчик ошибок (долг с дня 25)
app/logging.py           # структурные логи + request_id
app/metrics.py           # счётчики/латентность, /metrics
Dockerfile               # multi-stage, non-root, healthcheck
docker-compose.yml       # app + db + redis (+caddy для дня 56)
Caddyfile                # TLS и reverse proxy
.github/workflows/ci.yml # ruff + mypy + pytest на push/PR
.pre-commit-config.yaml
Makefile                 # короткие команды: make test, make lint, make up
```

Правило: тесты гоняются на **отдельной тестовой БД** `polka_test`; `app/errors.py` переезжает
все обработчики из `app/main.py` без изменения формата `{"error": {code, message, request_id}}`.

## Дни и содержание

| День | Тема | Что обязательно показать живьём |
|---|---|---|
| 52 | Тесты API | `pytest`, `httpx.AsyncClient` + ASGITransport, `dependency_overrides` для `get_session`, фикстуры, тестовая Postgres, `app/errors.py` и тесты формата ошибок; реальный прогон `pytest -q` с числом тестов |
| 53 | Стратегия тестов | пирамида, что не тестировать, ``pytest --cov`` с реальным процентом, фабрики, изоляция (транзакция/транкейт), параметризация; тест, который «зелёный, но бесполезный» |
| 54 | Линтеры и CI | `ruff check`/`ruff format`, `mypy app` с реальным числом ошибок и их починкой, `pre-commit`, GitHub Actions workflow, локальный прогон того же набора команд; чем CI отличается от «запустил у себя» |
| 55 | Docker | `Dockerfile` multi-stage (builder → runtime), non-root `USER`, `HEALTHCHECK`, `.dockerignore`, реальный `docker build` (размер образа до/после), `docker compose up` с app+db+redis, проверка healthcheck и повторного запуска |
| 56 | Прод-запуск | `uvicorn --workers 2` (или gunicorn+uvicorn worker), graceful shutdown по SIGTERM с реальным логом, Caddy как reverse proxy и TLS (локальный CA `caddy internal`), `--proxy-headers`, реальный curl через Caddy |
| 57 | Конфиг и наблюдаемость | секреты из env, миграции при деплое (отдельный шаг, не в lifespan), бэкап/восстановление Postgres (`pg_dump`/`pg_restore` с реальным дампом), структурные логи с `request_id`, `/metrics` с реальными счётчиками после нагрузки |
| 58 | **Сборка №7 + Петля №6** | нагрузка (locust или `httpx`-пул) с реальными цифрами RPS/p95, деплой-репетиция (compose на 127.0.0.1 + Caddy + миграции + healthcheck), чек-лист запуска, устный экзамен по всему курсу; петля №6 |

## Ограничения среды (проверено 5 декабря 2026)

- Python 3.15.2 (`/opt/homebrew/opt/python@3.15/bin/python3.15`), Node 26, git 2.50.1.
- Docker 29.10.1 + Compose v5.8.1, **демон запущен** (Docker Desktop). Образы тянутся из сети;
  если сети нет — использовать базовые образы, уже лежащие локально (`docker images`).
- Postgres 14.20 локально (`/opt/homebrew/bin/{initdb,pg_ctl,psql}`), одноразовый кластер в /tmp.
- Redis 8.6.0 локально.
- **Нет VPS, нет аккаунта Fly.io, нет GitHub-раннера.** Деплой — только «репетиция» на 127.0.0.1:
  compose + Caddy + миграции; про реальный сервер честно сказать, что команды те же, но
  выполнять их на своей машине читатель будет сам.
- GitHub Actions workflow пишется, но не исполняется здесь: показать YAML и объяснить шаги,
  локально прогнать те же команды (`ruff`, `mypy`, `pytest`).

## Смысловые требования

- Никаких «зелёных» тестов без assert: каждый тест проверяет код ответа и тело.
- Все проценты покрытия, размеры образов, RPS и p95 — реальные, с оговоркой «у тебя будет иначе».
- Dockerfile: pinned base (например `python:3.15-slim`), `--no-cache-dir`, `uvicorn` без `--reload`.
- Compose: `depends_on` с `condition: service_healthy`, отдельные тома, env из `.env`.
- Безопасность: non-root, `SECRET_KEY` не в образе, `.env` в `.dockerignore`.

## Что нельзя

- Не менять существующие эндпоинты и схемы.
- Не вводить сторонние OAuth-провайдеры и облака.
- Не переносить миграции в `lifespan` основного приложения.
- Не публиковать ничего в интернет.
