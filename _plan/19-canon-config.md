# Канон конфига «Полки» (после QA частей IV–VII)

Дата: 6 декабря 2026. Причина: части I–VI учили один конфиг (`env_prefix="POLKA_"`,
`access_token_ttl`), а v5 в днях 52–58 и собранный эталонный проект использовали другой
(без префикса, `access_ttl_minutes`, `refresh_ttl_days`) — читатель на дне 52 получал
другой `.env` без объяснения.

## Решение: один конфиг на всю «Полку»

**Имена переменных окружения — без префикса** (как в эталонном v5 и в капистоуне
«Кладовая»): `DATABASE_URL`, `SECRET_KEY`, `REDIS_URL`, `CACHE_ENABLED`,
`CACHE_TTL_SECONDS`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `COOKIE_SECURE`,
`CORS_ORIGINS`, `LINKS_SEED`, `DEBUG`, `APP_NAME`, `VERSION`, `APP_ENV`, `LOG_LEVEL`,
`DB_POOL_SIZE`, `MAX_UPLOAD_BYTES`, `MEDIA_DIR`, `RATE_LIMIT_PER_MINUTE`.

Почему без префикса (переписать обоснование в дне 21): имена — часть внешнего контракта
деплоя. В Docker Compose, в CI и на платформе переменные задаются один раз и называются
как есть; префикс добавляет второе имя для каждой настройки. Внутри одного приложения
конфликтов нет — конфликт возможен только когда два сервиса делят один набор переменных,
и тогда префикс — осознанный выбор, а не правило по умолчанию. В курсе — без префикса.

**Поля `Settings` (итоговый класс для v5, день 57):**

```python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "polka"
    version: str = "1.0.0"
    debug: bool = False
    links_seed: int = 3
    cors_origins: list[str] = ["http://localhost:5173", "https://polka.example"]

    database_url: str                                   # без дефолта
    redis_url: str = "redis://127.0.0.1:6390/0"

    secret_key: SecretStr = Field(min_length=32)        # без дефолта
    access_token_ttl: int = Field(default=1800, ge=60, le=86400)
    refresh_token_ttl: int = Field(default=1209600, ge=3600)
    cookie_secure: bool = False

    cache_enabled: bool = True
    cache_ttl_seconds: int = Field(default=30, ge=1, le=600)

    rate_limit_per_minute: int = Field(default=600, ge=1)
    max_upload_bytes: int = Field(default=5_000_000, ge=1024)
    media_dir: str = "media"

    app_env: Literal["dev", "prod"] = "dev"
    log_level: str = "INFO"
    db_pool_size: int = Field(default=5, ge=1, le=20)
```

- Имена полей дня 50/51 (`access_token_ttl`, `refresh_token_ttl`, `cookie_secure`) —
  канонические. День 52: `access_ttl_minutes` → `access_token_ttl`.
- День 47 — карточка «`app/settings.py`: + поля» с этими именами (без префикса);
  день 50 — `refresh_token_ttl`, `cookie_secure`; день 39 — `redis_url`, день 40 —
  `cache_enabled`.
- День 33/27/29 `.env` примеры — `DATABASE_URL`, день 48 — `SECRET_KEY`.
- День 57: полный merged-класс, `.env`/`.env.example` без префикса, выводы
  `ValidationError`/repr переснять реально с этим классом.
- Дни 52–58 используют `DATABASE_URL`/`SECRET_KEY` — это теперь согласовано
  с днями 21–51, менять их имена не нужно.

## Проверка

```bash
cd ne-zhdi-fastapi/site
grep -rn 'POLKA_' day-*.html        # пусто
grep -rn 'access_ttl_minutes\|refresh_ttl_days' day-*.html   # пусто
grep -rn 'env_prefix' day-*.html    # пусто
```
