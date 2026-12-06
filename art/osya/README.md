# Ося — исходник и сборка

Маскот курса «Не жди»: **осьминог-диспетчер**. Одна голова — event loop, восемь щупалец —
задачи. Нарисован руками в SVG (не нейросетью), анимация считается кодом — тот же приём,
что у Медянки в `lesson-18/tools/mascot/`.

Характер: спокойный, чуть ироничный, дружелюбный. Палитра из `site/assets/style.css`:
тело `#0f766e` / `#14b8a6`, присоски `#e3530f`, контур `#3d2b1f`, бумага `#faf5ea`,
карточки `#fffdf7`. Контур тонкий, формы округлые, глаза большие, кончики щупалец спиральные.

## Что здесь

| Файл | Что это |
|---|---|
| `osya.svg` | канонический персонаж, `viewBox="0 0 360 360"`. Смотрит вперёд, одно щупальце задумчиво поднято. Это источник для героя, аватара и GIF |
| `poses.svg` | четыре позы отдельными группами: `pose-wait` (ждёт, часы), `pose-work` (восемь карточек-задач), `pose-tangled` (узел), `pose-stuck` (прилип к тяжёлому ящику). Показывается по одной |
| `gen.py` | сборка: SVG на кадр → PNG (resvg) → GIF 320×320 + hero 900×900 + аватар 320×320 + контактный лист |
| `poses.py` | сборка `poses.svg`: переплёл щупальца в позах и расставил реквизит (часы, карточки, ящик) |
| `arms.py` | генератор щупалец: радиальный веер + спиральный кончик → заполненный контур. Использован один раз, пути уже записаны в SVG |
| `pose-*.png` | предпросмотр поз, 300×300, пересобирает `gen.py` |
| `avatar-variants/` | три варианта аватара: `avatar-a.webp` (полный рост, **выбран**), `avatar-b.webp` (крупный план), `avatar-c.webp` (бейдж в рамке) |
| `../contact-sheet.png` | все 20 кадров + крупный кадр + позы + варианты аватара, проверка глазами |

Выход пишется в `site/assets/img/`:

* `osya-hero.webp` — 900×900, прозрачный фон (герой на странице); им же
  закрывается `prefers-reduced-motion`;
* `osya-avatar.webp` — 320×320 на `#faf5ea` (статичный аватар). **Пока используется
  только в прекеше `site/sw.js`** — на страницах его нет, reduced motion подменяет GIF
  на `osya-hero.webp`;
* `osya.gif` — 200×200, 20 кадров по 100 мс, фон ровно `#faf5ea`, loop, ~163 КБ.

## Как пересобрать

Нужны **Python 3.10+**, **Pillow** и **numpy** (на этой машине — venv `/tmp/osya-venv`),
**Node.js** и **`@resvg/resvg-js`** (лежит в `/tmp/guide-tools/npm/node_modules`;
путь переопределяется флагом `--resvg-dir` или переменной `RESVG_NODE_MODULES`).

```bash
# один раз: python3 -m venv /tmp/osya-venv && /tmp/osya-venv/bin/pip install pillow numpy
/tmp/osya-venv/bin/python art/osya/gen.py              # всё: GIF, hero, аватар, позы, лист
/tmp/osya-venv/bin/python art/osya/gen.py --assets-only  # только osya.gif/hero/avatar (быстро)
/tmp/osya-venv/bin/python art/osya/gen.py --skip-sheet   # без контактного листа
```

`gen.py` собирает GIF 320×320 / 72 цвета (~388 КБ) — это исходник для правок, а на сайт
идёт сжатая версия 200×200 / 48 цветов (~163 КБ, рецепт ниже). После пересборки `gen.py`
сжатие нужно повторить, иначе `osya.gif` вернётся к 388 КБ.

Если правили `poses.py` (а не только `poses.svg`) — сначала `python3 art/osya/poses.py`,
потом `gen.py`. Если правили `arms.py` — его вывод нужно руками перенести в `osya.svg`
(или заново собрать SVG тем же способом): в проекте персонаж правится **в SVG**, а не в скрипте.

## Сжатие GIF для сайта

GIF показывается на 88 px (мобильный — 64 px), поэтому 320×320 из `gen.py` — с запасом.
Сжатие одним проходом Pillow: уменьшить до 200×200, собрать общую палитру 48 цветов,
вернуть ровно `#faf5ea` в фон и сохранить тот же цикл (20 кадров × 100 мс, loop).

```python
# /tmp/venv* с Pillow; art/osya/gen.py не трогаем — работаем с готовым GIF
from PIL import Image, ImageChops
BG = (250, 245, 234); SIZE, COLORS = 200, 48
src = Image.open("site/assets/img/osya.gif")  # после gen.py — исходник 320×320
frames = []
for i in range(src.n_frames):
    src.seek(i)
    frames.append(src.convert("RGB"))
small = [f.resize((SIZE, SIZE), Image.LANCZOS) for f in frames]
mont = Image.new("RGB", (SIZE * 5, SIZE * 4), BG)
for i, f in enumerate(small):
    mont.paste(f, ((i % 5) * SIZE, (i // 5) * SIZE))
pal = mont.quantize(colors=COLORS, method=Image.MEDIANCUT, dither=Image.NONE)
palette = list(pal.getpalette()) + [0] * (768 - len(pal.getpalette()))
bg = min(range(256), key=lambda i: sum((palette[3 * i + k] - BG[k]) ** 2 for k in range(3)))
palette[3 * bg:3 * bg + 3] = list(BG)
pal.putpalette(palette)
blank = Image.new("RGB", (SIZE, SIZE), BG)
out = []
for f in small:
    q = f.quantize(palette=pal, dither=Image.NONE)
    q.paste(bg, ImageChops.difference(f, blank).convert("L").point(lambda v: 255 if v == 0 else 0))
    out.append(q)
out[0].save("site/assets/img/osya.gif", save_all=True, append_images=out[1:],
            duration=100, loop=0, optimize=True, disposal=1)
```

Проверять глазами на 84 px: маскот узнаваем, моргание на кадрах 8–9 читается, фон
ровно `(250, 245, 234)` в каждом кадре, шов 19→0 не больше разницы соседних кадров.

## Как устроена анимация

`gen.py` находит группы по `id` регулярками и подставляет параметры кадра:

1. **покачивание головы** — `transform` группы `#head`:
   `translate(0 bob) rotate(tilt 180 196)`, где
   `tilt = 2,6·sin φ + 0,7·sin 2φ`, `bob = 1,8·sin(φ−0,7) + 0,5·sin 2φ`;
2. **моргание** — на кадрах 8–9 включается `#eyes-closed`, выключается `#eyes-open`
   (кадр 10 снова открыт): `display="none"` ставится/снимается;
3. **шевеление щупалец** — `transform` групп `#arm-1`…`#arm-8`:
   `rotate(a 180 202)` (восьмое — вокруг своего основания), где
   `a = amp·sin(φ + 0,6·arm) + 0,5·sin(2φ + 0,4·arm)`, `amp` — 1,6…2,6° у нижних и 3,2° у поднятого;
4. **фон GIF** — палитра одна на весь ролик, цвет фона ставится принудительно
   (`quantize_to`), иначе квантование сдвигает `#faf5ea` на 1–2 единицы.

Период — ровно `FRAMES = 20` кадров, все синусы с целыми кратными частотой, поэтому
петля бесшовная: разница последнего и первого кадра не больше разницы соседних.
Моргание — единственное «событие» в цикле.

## Как менять персонажа

Почти всё — константы и группы в `osya.svg` и числа в верхней части `gen.py`:

* **геометрия головы** — путь `#head` и такой же путь в `<defs><clipPath id="headClip">`
  (править синхронно), плюс блик и тень внутри `clip-path`;
* **глаза, брови, улыбка, румянец** — группы `#eyes-open`, `#eyes-closed`, `#brows`,
  `#mouth`, `#cheeks`;
* **щупальца** — `#arm-1`…`#arm-8`: заливка, присоски, блик внутри группы; параметры
  веера (углы, длины, закрутка) — в `arms.py`, вывод записывается в SVG;
* **наклон/амплитуды анимации** — `HEAD_TILT_AMP`, `ARM_AMP`, `FRAMES`, `DURATION`,
  `BLINK_AT`, `PALETTE_COLORS` в `gen.py`;
* **размеры и фон** — `SIZE`, `HERO`, `SS`, `BG`; цвета — только из палитры сайта.

## Проверка

* `art/contact-sheet.png` — все кадры разом: видно моргание (8–9), наклон головы,
  движение кончиков; там же позы и варианты аватара;
* GIF смотреть на 84–96 px (реальный показ на сайте) и на 200 px (исходный размер) —
  лицо и щупальца должны читаться, кончики не сливаться;
* герой — на светлом и тёмном фоне (прозрачность);
* фон GIF в каждом кадре ровно `(250, 245, 234)`;
* `osya.gif` ≤ 180 КБ (сейчас ~163 КБ): если превысил — уменьшать палитру (сейчас 48)
  или размер кадра; цикл и 100 мс на кадр сохранять.

## Правила

* никакого текста внутри картинки: подписи и реплики живут в HTML;
* позы не заменяют схему — это иллюстрация состояния, а не объяснение;
* `prefers-reduced-motion` на сайте подменяет GIF на `osya-hero.webp`, а не останавливает
  анимацию; `osya-avatar.webp` пока лежит только в прекеше `sw.js`.
