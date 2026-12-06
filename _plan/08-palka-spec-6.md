# «Полка»: канон для части VI (дни 46–51) — аутентификация

Продолжение `_plan/07-palka-spec-5.md`. К дню 46 «Полка v3» живёт на Postgres, Redis,
с фоновыми задачами, кэшем, SSE, WebSocket, файлами и лимитами. Пользователей пока нет.

## Что есть к дню 46

- `app/{main,models,orm,repo,deps,settings,middleware,http,meta,tasks,worker,cache,limits,events,media,after}.py`
- Эндпоинты `/health`, `/links` (+ `/refresh`, `/preview` SSE), `/ws/links`, `/media`.
- Таблицы `links`, `tags`, `link_tags`, `link_idempotency`; Alembic.

## Что добавляется (имена фиксированы)

```
app/security.py      # PasswordHash (pwdlib[argon2]), create_access_token/decode_token (PyJWT)
app/auth.py          # get_current_user (OAuth2PasswordBearer), require_user
app/tokens.py        # refresh-токены: создание/хеш/проверка/отзыв (таблица refresh_tokens)
app/routers/auth.py  # /auth/register, /auth/token, /auth/refresh, /auth/logout, /auth/me
```

Таблицы (миграцией):

```sql
-- users
id            serial primary key
email         text not null unique
password_hash text not null
is_active     boolean not null default true
created_at    timestamptz not null default now()

-- links: добавляется владелец
owner_id      int null references users(id) on delete cascade   -- null = анонимная/старая ссылка

-- refresh_tokens
id         serial primary key
user_id    int not null references users(id) on delete cascade
token_hash text not null unique
expires_at timestamptz not null
revoked_at timestamptz null
created_at timestamptz not null default now()
```

## Эндпоинты (новые; старые пути не меняем)

| Метод и путь | Смысл | День |
|---|---|---|
| `POST /auth/register` | регистрация: `{email, password}` → 201 `UserRead` | 46 |
| `POST /auth/token` | OAuth2 password flow, form `username/password` → `{access_token, token_type, expires_in, refresh_token}` | 47–48 |
| `POST /auth/refresh` | обмен refresh-токена на новую пару (ротация) | 50 |
| `POST /auth/logout` | отзыв refresh-токена, очистка cookie | 50 |
| `GET /auth/me` | текущий пользователь `UserRead` | 49 |

Правила доступа к `/links` (день 49):
- все операции требуют `Depends(get_current_user)` → без токена 401;
- `GET /links` возвращает **свои** ссылки; публичные (`is_public=true`) видны и без владельца — но список
  по умолчанию только свой;
- `PATCH/DELETE /links/{id}` чужой ссылки → **404**, не 403 (не раскрываем существование) — IDOR разбирается на дне 49.

## Схемы Pydantic (в `app/models.py`)

- `UserCreate` (`EmailStr`, `password: str = Field(min_length=8)`)
- `UserRead` (`id`, `email`, `is_active`, `created_at`)
- `Token` (`access_token`, `token_type="bearer"`, `expires_in`, `refresh_token`)
- `LinkRead` + `owner_id: int | None` (не ломает существующие ответы: поле новое, nullable).

## Среда (проверено на Python 3.15.2)

- `pwdlib 0.4.2` (`PasswordHash.recommended()` → argon2id), `pyjwt 2.15.1`, `email-validator 2.4.0`,
  `python-multipart` (для формы `/auth/token`).
- Postgres 14.20 — одноразовый кластер в /tmp на 5544; Redis 8.6.0 — если нужен (429 и кэш из части V).
- Секреты в `.env`: `SECRET_KEY=...`, `ACCESS_TOKEN_TTL=900`, `REFRESH_TOKEN_TTL=604800`; `.env` в git не попадает.

## Смысловые требования

- **46**: зачем хеши, соль, почему не sha256/md5, argon2id и его параметры, `hash`/`verify`,
  реальный замер «сколько занимает один verify» (~0.1–0.3 с), константное сравнение, что хранится в БД,
  `POST /auth/register`, `EmailStr`, минимальная длина, что вернуть наружу (никогда `password_hash`).
- **47**: JWT — три части, base64url, `header.payload.signature`, подпись HS256, `exp`, `sub`;
  разобрать токен вручную в Python, проверить подпись, показать подделку (изменён `sub` → отказ),
  `algorithms=["HS256"]` обязателен, `decode` с проверкой `exp`.
- **48**: OAuth2 password flow — `/auth/token` с `OAuth2PasswordRequestForm`, `tokenUrl` в схеме,
  кнопка Authorize в `/docs`, реальный curl и `Authorization: Bearer`, `WWW-Authenticate: Bearer`.
- **49**: `get_current_user` — цепочка зависимостей, `OAuth2PasswordBearer`, 401 без токена,
  просроченный/битый токен, `require_user`, владение ссылками, IDOR: чужой id → 404.
- **50**: refresh-токены: опаковый случайный токен, в БД только хеш, TTL, ротация при обмене,
  отзыв при logout, клиент хранит в `HttpOnly` cookie (`Secure`, `SameSite`), CSRF и зачем
  `access` в памяти; реальный сценарий «истёк access → 401 → refresh → 200».
- **51** (kind: build): «Полка v4» — пользователи, приватные закладки, владение, тесты 401/403/404,
  миграция, коммит, отчёт; затем **Петля №5** (вопросы, карточки, ретро) — как в днях 36 и 45.

## Что нельзя

- Не менять старые пути (`/links` остаётся, меняется только требование авторизации — это и есть тема).
- Не тащить OAuth2 сторонних провайдеров (Google/GitHub) — часть VIII.
- Не хранить пароли/refresh-токены в открытом виде.
- Не отключать rate limit и кэш из части V.
