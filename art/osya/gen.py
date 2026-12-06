#!/usr/bin/env python3
"""Ося — сборка анимации и статичных картинок из исходного SVG.

Что делает:
  1. читает исходник art/osya/osya.svg (векторная графика, руками; щупальца
     построены arms.py и записаны в SVG путями);
  2. подставляет в него параметры кадра (наклон/подъём головы, моргание,
     покачивание каждого щупальца);
  3. рендерит кадры в PNG (resvg) и собирает GIF 320x320, фон #faf5ea;
  4. рендерит статичного героя 900x900 с прозрачностью и аватар 320x320;
  5. если есть art/osya/poses.svg — рендерит позы (wait/work/tangled/stuck);
  6. собирает contact-sheet.png: все кадры + позы + варианты аватара.

Запуск (из любой папки):
    python3 art/osya/gen.py

Требования:
    * Node.js и @resvg/resvg-js — путь задаётся через --resvg-dir,
      переменную окружения RESVG_NODE_MODULES или по умолчанию
      /tmp/guide-tools/npm/node_modules;
    * Pillow и numpy (pip install pillow numpy).

Пересборка ничего не ломает: файлы в site/assets/img/osya-*.webp|gif
и art/osya/contact-sheet.png перезаписываются.
"""

from __future__ import annotations

import argparse
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent          # art/osya
ART = HERE.parent                               # art
NZ = ART.parent                                 # ne-zhdi-fastapi
IMG = NZ / "site" / "assets" / "img"            # сюда пишутся ассеты сайта
SRC = HERE / "osya.svg"
POSES_SRC = HERE / "poses.svg"

SIZE = 320                  # кадр GIF / аватар
HERO = 900                  # статичный герой
SS = 2                      # суперсэмплинг кадра: рендерим x2 и уменьшаем
BG = (250, 245, 234)        # #faf5ea — --paper из site/assets/style.css
BG_HEX = "#faf5ea"
FRAMES = 20                 # кадров в цикле (20-24 — чтобы GIF остался лёгким)
DURATION = 100              # мс на кадр -> ровно 2 с на цикл
PALETTE_COLORS = 72
BLINK_AT = 0.42             # доля цикла, где моргает: кадры BLINK_AT и +1
POSES = ("wait", "work", "tangled", "stuck")

# наклон/покачивание головы: период ровно FRAMES кадров -> петля бесшовная
HEAD_TILT_CENTER = (180, 196)
HEAD_TILT_AMP = (2.6, 0.7)          # sin(φ), sin(2φ)
ARM_AMP = {1: 1.6, 2: 2.2, 3: 2.6, 4: 2.0, 5: 2.6, 6: 2.2, 7: 1.6, 8: 3.2}

RENDER_JS = r"""
const fs = require('fs');
const path = require('path');
const { Resvg } = require(path.join(process.argv[2], '@resvg', 'resvg-js'));
const [, , resvgDir, inp, out, width, bg] = process.argv;
const svg = fs.readFileSync(inp, 'utf8');
const opts = { fitTo: { mode: 'width', value: parseInt(width, 10) } };
if (bg && bg !== 'none') opts.background = bg;
fs.writeFileSync(out, new Resvg(svg, opts).render().asPng());
"""

HEAD_RE = re.compile(r'(<g id="head"[^>]*?)transform="[^"]*"')
ARM_RE = re.compile(r'(<g id="arm-(\d+)"[^>]*?)transform="rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)"')

# ---------------------------------------------------------------- параметры


def frame_params(i: int) -> tuple[float, float, bool, dict[int, float]]:
    """Наклон, подъём, моргание и углы щупалец для кадра i (цикл бесшовный)."""
    phase = 2 * math.pi * i / FRAMES
    tilt = HEAD_TILT_AMP[0] * math.sin(phase) + HEAD_TILT_AMP[1] * math.sin(2 * phase + 0.9)
    bob = 1.8 * math.sin(phase - 0.7) + 0.5 * math.sin(2 * phase + 0.4)
    angles = {}
    for arm, amp in ARM_AMP.items():
        # волна бежит по щупальцам: фаза сдвигается с номером, но остаётся
        # целым кратным 2π/FRAMES -> шов цикла не виден
        angles[arm] = amp * math.sin(phase + 0.6 * arm) + 0.5 * math.sin(2 * phase + 0.4 * arm)
    blink = i in (int(FRAMES * BLINK_AT), int(FRAMES * BLINK_AT) + 1)
    return tilt, bob, blink, angles


def with_head(svg: str, tilt: float, bob: float) -> str:
    transform = f"translate(0 {bob:.2f}) rotate({tilt:.2f} {HEAD_TILT_CENTER[0]} {HEAD_TILT_CENTER[1]})"
    return HEAD_RE.sub(lambda m: f'{m.group(1)}transform="{transform}"', svg, count=1)


def with_arms(svg: str, angles: dict[int, float]) -> str:
    def repl(m: re.Match[str]) -> str:
        arm = int(m.group(2))
        angle = angles.get(arm, 0.0)
        return (f'{m.group(1)}transform="rotate({angle:.2f} {m.group(4)} {m.group(5)})"')

    new, n = ARM_RE.subn(repl, svg)
    if n < 7:
        raise SystemExit(f"gen.py: в SVG найдено только {n} щупалец (ожидалось 8)")
    return new


def with_display(svg: str, gid: str, visible: bool) -> str:
    pattern = re.compile(r'<g id="%s"[^>]*>' % re.escape(gid))

    def repl(m: re.Match[str]) -> str:
        tag = re.sub(r'\s+display="[^"]*"', "", m.group(0))
        return tag[:-1] + ("" if visible else ' display="none"') + ">"

    new, n = pattern.subn(repl, svg, count=1)
    if n != 1:
        raise SystemExit(f'gen.py: в SVG не найден <g id="{gid}">')
    return new


def compose_frame(svg: str, tilt: float, bob: float, blink: bool, angles: dict[int, float]) -> str:
    svg = with_head(svg, tilt, bob)
    svg = with_arms(svg, angles)
    svg = with_display(svg, "eyes-open", not blink)
    svg = with_display(svg, "eyes-closed", blink)
    return svg


# ---------------------------------------------------------------- рендеринг


class Renderer:
    def __init__(self, resvg_dir: str, workdir: Path):
        self.node = shutil.which("node") or shutil.which("nodejs")
        if not self.node:
            raise SystemExit("gen.py: не найден node — поставь Node.js")
        self.resvg_dir = resvg_dir
        self.workdir = workdir
        self.js = workdir / "render.cjs"
        self.js.write_text(RENDER_JS, encoding="utf-8")
        self._n = 0
        if not (Path(resvg_dir) / "@resvg" / "resvg-js").exists():
            raise SystemExit(
                f"gen.py: не найден @resvg/resvg-js в {resvg_dir}\n"
                "укажи путь через --resvg-dir или $RESVG_NODE_MODULES"
            )

    def png(self, svg: str, width: int, bg: str | None) -> Image.Image:
        self._n += 1
        stem = f"frame-{self._n:04d}"
        src = self.workdir / f"{stem}.svg"
        out = self.workdir / f"{stem}.png"
        src.write_text(svg, encoding="utf-8")
        subprocess.run(
            [self.node, str(self.js), self.resvg_dir, str(src), str(out), str(width), bg or "none"],
            check=True,
        )
        return Image.open(out).convert("RGBA")

    def render(self, svg: str, size: int, bg: str | None, ss: int = SS) -> Image.Image:
        """Рендер в size×size с суперсэмплингом (чёткие тонкие контуры)."""
        img = self.png(svg, size * ss, bg)
        return img.resize((size, size), Image.LANCZOS) if ss > 1 else img


def on_paper(img: Image.Image, size: int, bg: tuple[int, int, int] = BG) -> Image.Image:
    flat = Image.new("RGB", (size, size), bg)
    flat.paste(img, (0, 0), img)
    return flat


# ---------------------------------------------------------------- анимация


def quantize_to(frame: Image.Image, pal: list[int], size: int) -> Image.Image:
    """Квантует кадр в общую палитру; фон получает ровно нужный цвет.

    Своя реализация вместо Image.quantize(palette=...): та пересобирает
    палитру и сдвигает цвет фона, а страница ждёт ровно #faf5ea.
    """
    arr = np.asarray(frame, dtype=np.uint8).reshape(-1, 3)
    pal_arr = np.array([pal[3 * i:3 * i + 3] for i in range(256)], dtype=np.int32)
    uniq, inv = np.unique(arr, axis=0, return_inverse=True)
    dist = ((uniq.astype(np.int32)[:, None, :] - pal_arr[None, :, :]) ** 2).sum(-1)
    idx = dist.argmin(1).astype(np.uint8)
    out = Image.fromarray(idx[inv].reshape(size, size), "P")
    out.putpalette(pal)
    return out


def build_gif(renderer: Renderer, source: str) -> Path:
    frames: list[Image.Image] = []
    for i in range(FRAMES):
        tilt, bob, blink, angles = frame_params(i)
        image = renderer.render(compose_frame(source, tilt, bob, blink, angles), SIZE, BG_HEX)
        frames.append(on_paper(image, SIZE))

    # одна общая палитра на весь ролик, иначе движущиеся части «мигают» цветом
    cols = 6
    rows = math.ceil(FRAMES / cols)
    montage = Image.new("RGB", (SIZE * cols, SIZE * rows), BG)
    for i, frame in enumerate(frames):
        montage.paste(frame, ((i % cols) * SIZE, (i // cols) * SIZE))
    palette = montage.quantize(colors=PALETTE_COLORS, method=Image.MEDIANCUT, dither=Image.NONE)
    pal = list(palette.getpalette() or [])
    pal += [0] * (768 - len(pal))
    bg_idx = min(range(256), key=lambda i: sum((pal[3 * i + k] - BG[k]) ** 2 for k in range(3)))
    pal[3 * bg_idx:3 * bg_idx + 3] = list(BG)
    quantized = [quantize_to(frame, pal, SIZE) for frame in frames]

    gif = IMG / "osya.gif"
    quantized[0].save(
        gif,
        save_all=True,
        append_images=quantized[1:],
        duration=DURATION,
        loop=0,
        optimize=True,
        disposal=1,
    )
    return gif


# ---------------------------------------------------------------- статика


def build_hero(renderer: Renderer, source: str) -> Path:
    hero = renderer.render(source, HERO, None, ss=2)
    path = IMG / "osya-hero.webp"
    hero.save(path, "WEBP", lossless=True, quality=100, method=6)
    return path


def build_avatar(renderer: Renderer, source: str) -> Path:
    """Аватар: персонаж на бумаге, чуть крупнее, чем в герое (читается на 32–96 px)."""
    margin = 10
    inner = SIZE - margin * 2
    face = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    # лёгкий зум: рендерим 360-бокс на inner по ширине и ставим по центру
    img = renderer.render(source, inner, None, ss=2)
    face.paste(img, (margin, margin), img)
    path = IMG / "osya-avatar.webp"
    on_paper(face, SIZE).save(path, "WEBP", lossless=True, quality=100, method=6)
    return path


def avatar_variants(renderer: Renderer, source: str) -> list[Path]:
    """2–3 варианта аватара для выбора: полный рост, крупный план, бейдж."""
    out: list[Path] = []
    var_dir = HERE / "avatar-variants"
    var_dir.mkdir(exist_ok=True)

    # A — полный рост на бумаге
    a = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    img = renderer.render(source, SIZE - 24, None, ss=2)
    a.paste(img, (12, 12), img)
    pa = var_dir / "avatar-a.webp"
    on_paper(a, SIZE).save(pa, "WEBP", lossless=True, quality=100, method=6)
    out.append(pa)

    # B — крупный план: голова и плечи
    big = renderer.render(source, SIZE * 2, None, ss=2)
    # координаты в 360-боксе -> доля от 640
    f = (SIZE * 2) / 360.0
    box = tuple(int(v * f) for v in (36, 12, 324, 300))
    crop = big.crop(box).resize((SIZE, SIZE), Image.LANCZOS)
    pb = var_dir / "avatar-b.webp"
    on_paper(crop, SIZE).save(pb, "WEBP", lossless=True, quality=100, method=6)
    out.append(pb)

    # C — бейдж: бумажная карточка со скруглением и бирюзовой рамкой
    card = Image.new("RGB", (SIZE * 4, SIZE * 4), BG)
    d = ImageDraw.Draw(card)
    pad, rad = 26, 84
    d.rounded_rectangle((pad, pad, SIZE * 4 - pad, SIZE * 4 - pad), radius=rad,
                        fill=(255, 253, 247), outline=(15, 118, 110), width=10)
    body = renderer.render(source, int((SIZE * 4 - pad * 2) * 0.86), None, ss=2)
    ox = (SIZE * 4 - body.width) // 2
    oy = (SIZE * 4 - body.height) // 2
    card.paste(body, (ox, oy), body)
    pc = var_dir / "avatar-c.webp"
    card.resize((SIZE, SIZE), Image.LANCZOS).save(pc, "WEBP", lossless=True, quality=100, method=6)
    out.append(pc)

    # один лист с тремя вариантами — удобно сравнивать, не открывая файлы по одному
    pad = 16
    strip = Image.new("RGB", (SIZE * 3 + pad * 4, SIZE + pad * 2), BG)
    for k, path in enumerate(out):
        im = Image.open(path).convert("RGB")
        strip.paste(im, (pad + k * (SIZE + pad), pad))
    strip.save(var_dir / "variants.png", optimize=True)
    return out


# ---------------------------------------------------------------- позы


def build_poses(renderer: Renderer) -> list[Path]:
    if not POSES_SRC.exists():
        return []
    source = POSES_SRC.read_text(encoding="utf-8")
    paths = []
    for pose in POSES:
        svg = source
        for other in POSES:
            svg = with_display(svg, f"pose-{other}", other == pose)
        img = renderer.render(svg, 300, BG_HEX, ss=2)
        path = HERE / f"pose-{pose}.png"
        on_paper(img, 300).save(path, "PNG", optimize=True)
        paths.append(path)
    return paths


# ---------------------------------------------------------------- контактный лист


def build_contact_sheet(renderer: Renderer, source: str, poses: list[Path], variants: list[Path]) -> Path:
    """Все кадры + крупный кадр + позы + варианты аватара: проверка глазами.

    Раскладка: сверху сетка кадров анимации (по порядку слева-направо),
    снизу — крупный канонический кадр, четыре позы и три варианта аватара.
    Подписей нет: изображение должно читаться само, а порядок описан в README.
    """
    thumb = 150
    cols = 6
    rows = math.ceil(FRAMES / cols)
    grid_h = thumb * rows
    sheet_w = thumb * cols
    sheet = Image.new("RGB", (sheet_w, grid_h + 320), (239, 229, 210))

    for i in range(FRAMES):
        tilt, bob, blink, angles = frame_params(i)
        frame = renderer.render(compose_frame(source, tilt, bob, blink, angles), thumb, BG_HEX)
        sheet.paste(on_paper(frame, thumb), ((i % cols) * thumb, (i // cols) * thumb))

    big = renderer.render(source, 300, None, ss=2)
    sheet.paste(on_paper(big, 300), (8, grid_h + 10))

    for k, path in enumerate(poses):
        p = Image.open(path).convert("RGB").resize((145, 145), Image.LANCZOS)
        sheet.paste(p, (320 + k * 145, grid_h + 10))

    for k, path in enumerate(variants):
        p = Image.open(path).convert("RGB").resize((145, 145), Image.LANCZOS)
        sheet.paste(p, (320 + k * 145, grid_h + 165))

    path = ART / "contact-sheet.png"
    sheet.save(path, optimize=True)
    return path


# ---------------------------------------------------------------- main


def main() -> None:
    parser = argparse.ArgumentParser(description="Собрать GIF/WebP/контактный лист маскота Ося")
    parser.add_argument(
        "--resvg-dir",
        default=os.environ.get("RESVG_NODE_MODULES", "/tmp/guide-tools/npm/node_modules"),
        help="папка node_modules, где лежит @resvg/resvg-js",
    )
    parser.add_argument("--skip-sheet", action="store_true", help="не собирать контактный лист")
    parser.add_argument("--assets-only", action="store_true", help="только hero/avatar/gif, без поз и листа")
    args = parser.parse_args()

    if not SRC.exists():
        raise SystemExit(f"gen.py: нет исходника {SRC}")
    source = SRC.read_text(encoding="utf-8")
    IMG.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="osya-") as tmp:
        renderer = Renderer(args.resvg_dir, Path(tmp))
        hero = build_hero(renderer, source)
        avatar = build_avatar(renderer, source)
        gif = build_gif(renderer, source)
        poses = [] if args.assets_only else build_poses(renderer)
        variants = [] if args.assets_only else avatar_variants(renderer, source)
        sheet = None
        if not args.skip_sheet and not args.assets_only:
            sheet = build_contact_sheet(renderer, source, poses, variants)

    def kb(path: Path) -> str:
        return f"{path.stat().st_size / 1024:.0f} КБ"

    def rel(path: Path) -> str:
        return str(path.relative_to(NZ))

    print(f"GIF    {rel(gif)}   {FRAMES} кадров x {DURATION} мс   {kb(gif)}")
    print(f"герой  {rel(hero)}   {HERO}x{HERO}   {kb(hero)}")
    print(f"аватар {rel(avatar)}   {SIZE}x{SIZE}   {kb(avatar)}")
    for p in poses:
        print(f"поза   {rel(p)}   300x300   {kb(p)}")
    for p in variants:
        print(f"вариант {rel(p)}   {SIZE}x{SIZE}   {kb(p)}")
    if sheet:
        print(f"лист   {rel(sheet)}   {kb(sheet)}")


if __name__ == "__main__":
    main()
