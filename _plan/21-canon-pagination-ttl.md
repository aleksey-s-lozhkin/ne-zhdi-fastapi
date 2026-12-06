# Канон ответа списка и TTL (дни 40–58)

Дата: 6 декабря 2026. Источник: `_plan/20-verify-config-migrations.md` (3 существенных).

## 1. `GET /links` — конверт `LinkPage`

**Решение:** начиная с дня 40 список ссылок отдаётся объектом пагинации, а не плоским
массивом. Так уже работают дни 53 (тесты), 54 (mypy `LinkPage`) и 58 (ответ v5);
приводим к этому и более ранние дни.

```python
class LinkPage(BaseModel):
    items: list[LinkRead]
    total: int
    limit: int
    offset: int
```

- `GET /links?tag=&q=&limit=10&offset=0` → `LinkPage`; `limit` по умолчанию 10,
  `offset` 0; `total` — сколько всего подходит под фильтр.
- День 40: вводит схему и конверт (`app/schemas.py` + обработчик), кэш хранит
  `LinkPage.model_dump(mode="json")`; выводы `curl` переснять реально
  (items, total, limit, offset; `Cache-Control`, `ETag`).
- Дни 41/44/45/49/51: ответы-списки, критерии и curl-примеры — в конверте;
  в днях, где показан ответ, переснять вывод.
- День 52/53: тесты бьют по `body["items"]`/`body["total"]` — уже так.
- День 58: ответ v5 `{"items":[…],"total":…, …}` — согласован; оставить.
- Капистоун «Кладовая» (дни 60–62) уже использует `items/total/limit/offset/pages` —
  не трогать.

## 2. TTL токенов

Дефолты класса `Settings`: `access_token_ttl=1800`, `refresh_token_ttl=1209600`.
«Полка» переопределяет в `.env`: **`ACCESS_TOKEN_TTL=900`**, **`REFRESH_TOKEN_TTL=604800`**
(15 минут и 7 дней) — так в днях 47/48/50/51/52. Значит полный `.env` и repr дня 57
обязаны показывать 900/604800, а не дефолты.

## 3. Статистика v5 (день 58)

`git show --stat` эталонного v5 — реальный: **49 files changed, 2204 insertions(+)**
(не 2203), и в нём есть `alembic/versions/0001_initial.py | 81` — то есть миграция
в диффе есть, одна. Честная формулировка: «сводка коммита эталона: миграция одна
(`0001_initial.py`); в твоём проекте цепочка 0001–0005 пришла из сборок №5–№6,
поэтому `alembic upgrade head` покажет пять переходов». Не утверждать, что миграций
в диффе нет.

## Проверка

```bash
cd ne-zhdi-fastapi/site
grep -rn 'list\[LinkRead\]' day-*.html        # не должно остаться как ответ API
grep -rn 'ACCESS_TOKEN_TTL=\|REFRESH_TOKEN_TTL=' day-57.html   # 900 / 604800
grep -rn '2203' day-58.html                   # пусто
```
