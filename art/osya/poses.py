#!/usr/bin/env python3
"""Compose art/osya/poses.svg: Ося в позах (ждёт / работает / запутался / прилип).

Позы — это отдельные группы внутри одного SVG, показываются по одной
(gen.py снимает display="none" с нужной группы). Щупальца строятся arms.py.

Запуск: python3 art/osya/poses.py   (перезаписывает art/osya/poses.svg)
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import arms as A


def catmull(pts, per=6):
    return A.catmull(pts, per)


def shine(pts):
    line = A.catmull(pts, 4)
    hl = line[2:int(len(line) * 0.58)]
    return "M " + " L ".join(f"{p[0]:.1f} {p[1]:.1f}" for p in hl)


def pose_arm(pts, w0, w1, fill="url(#armGrad)", suckers=(0.3, 0.5, 0.7), side=1, shine_on=True):
    d, circles = A.arm(pts, w0, w1, suckers, side)
    out = [f'        <path d="{d}" fill="{fill}" stroke="#3d2b1f" stroke-width="3.6" stroke-linejoin="round"/>']
    if shine_on:
        out.append(f'        <path d="{shine(pts)}" fill="none" stroke="url(#shine)" stroke-width="4.2" stroke-linecap="round"/>')
    for x, y, r in circles:
        out.append(f'        <circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="#e3530f"/>')
    return "\n".join(out)


def rad_pts(base, angle_deg, length, bend=0.0):
    a = math.radians(angle_deg)
    dx, dy = math.sin(a), math.cos(a)
    bx, by = math.cos(a), -math.sin(a)
    pts = []
    for i in range(9):
        t = i / 8
        r = length * t
        k = bend * t * t
        pts.append((base[0] + dx * r + bx * k, base[1] + dy * r + by * k))
    return pts


BASE = (180, 202)

HEAD = """    <use href="#head-base"/>
    <g id="cheeks">
      <ellipse cx="120" cy="168" rx="13" ry="8" fill="#e3530f" opacity="0.18"/>
      <ellipse cx="240" cy="168" rx="13" ry="8" fill="#e3530f" opacity="0.18"/>
    </g>"""

EYES = """    <g id="eyes-open">
      <ellipse cx="142" cy="139" rx="21" ry="23.5" fill="#fffdf7" stroke="#3d2b1f" stroke-width="3.4"/>
      <circle cx="142" cy="140.5" r="11" fill="#241d16"/>
      <circle cx="137.4" cy="134.6" r="4.6" fill="#ffffff"/>
      <circle cx="146.4" cy="145.4" r="2.4" fill="#ffffff" opacity="0.8"/>
      <ellipse cx="218" cy="139" rx="21" ry="23.5" fill="#fffdf7" stroke="#3d2b1f" stroke-width="3.4"/>
      <circle cx="218" cy="140.5" r="11" fill="#241d16"/>
      <circle cx="213.4" cy="134.6" r="4.6" fill="#ffffff"/>
      <circle cx="222.4" cy="145.4" r="2.4" fill="#ffffff" opacity="0.8"/>
    </g>"""


def brows(d_left, d_right):
    return f"""    <g id="brows" fill="none" stroke="#3d2b1f" stroke-width="3.4" stroke-linecap="round">
      <path d="{d_left}"/>
      <path d="{d_right}"/>
    </g>"""


def mouth(d):
    return f'    <g id="mouth"><path d="{d}" fill="none" stroke="#3d2b1f" stroke-width="3.6" stroke-linecap="round"/></g>'


# ------------------------------------------------------------------ позы

def pose_wait() -> str:
    parts = ["      <!-- нижние щупальца: обычный веер -->"]
    for ang, ln, bend, curl, cr in A.LOWER:
        pts = A.tentacle_points(BASE, ang, ln, bend, curl, cr, turns=1.05)
        fill = "url(#armGradBack)" if abs(ang) in (54, 18) else "url(#armGrad)"
        parts.append(pose_arm(pts, 25, 4.0, fill, A.SUCKERS, 1 if ang < 0 else -1))
    # правое щупальце поднимает часы
    held = [(246, 184), (286, 174), (310, 156), (314, 142), (304, 138)]
    parts.append(pose_arm(held, 23, 11, "url(#armGrad)", (0.55,), 1, shine_on=True))
    clock = """      <g id="clock">
        <circle cx="310" cy="98" r="34" fill="#fffdf7" stroke="#3d2b1f" stroke-width="4.4"/>
        <circle cx="310" cy="98" r="27" fill="none" stroke="#e7dcc9" stroke-width="2.6"/>
        <g stroke="#3d2b1f" stroke-width="3" stroke-linecap="round">
          <path d="M 310 72 V 78"/><path d="M 310 118 V 124"/>
          <path d="M 284 98 H 290"/><path d="M 330 98 H 336"/>
        </g>
        <path d="M 310 98 L 310 78" fill="none" stroke="#3d2b1f" stroke-width="4.4" stroke-linecap="round"/>
        <path d="M 310 98 L 324 104" fill="none" stroke="#3d2b1f" stroke-width="3.6" stroke-linecap="round"/>
        <circle cx="310" cy="98" r="4.6" fill="#e3530f"/>
      </g>"""
    parts.append(clock)
    parts.append(HEAD)
    parts.append(brows("M 118 106 Q 140 99 164 105", "M 196 100 Q 220 94 242 103"))
    parts.append(EYES)
    parts.append(mouth("M 158 176 Q 180 191 202 176"))
    return f'  <g id="pose-wait">\n' + "\n".join(parts) + "\n  </g>"


def card(x, y, deg, dot="#e3530f"):
    return f"""      <g transform="translate({x:.1f} {y:.1f}) rotate({deg:.1f})">
        <rect x="-19" y="-14" width="38" height="28" rx="6" fill="#fffdf7" stroke="#3d2b1f" stroke-width="2.7"/>
        <circle cx="-10" cy="-1" r="3.2" fill="{dot}"/>
        <path d="M -2.5 -5 H 12 M -2.5 1 H 12 M -2.5 7 H 6" fill="none" stroke="#d8c9ad" stroke-width="2.5" stroke-linecap="round"/>
      </g>"""


def pose_work() -> str:
    parts = ["      <!-- восемь щупалец держат восемь карточек-задач -->"]
    angles = [-75, -53, -32, -11, 11, 32, 53, 75]
    jitter = [0, 3, -2, 2, -2, 2, -3, 0]
    fills = ["url(#armGradBack)", "url(#armGrad)"] * 4
    for i, ang in enumerate(angles):
        a = math.radians(ang)
        tipx = BASE[0] + math.sin(a) * 128
        tipy = BASE[1] + math.cos(a) * 128
        dist = 128 - 20
        pts = rad_pts(BASE, ang, dist, bend=3 if i % 2 else -3)
        parts.append(pose_arm(pts, 24, 6, fills[i], (0.34, 0.56), 1 if ang < 0 else -1))
        parts.append(card(tipx, tipy, ang + jitter[i]))
    parts.append(HEAD)
    parts.append(brows("M 120 107 Q 142 103 164 108", "M 196 105 Q 220 101 240 108"))
    parts.append(EYES)
    parts.append(mouth("M 162 177 Q 180 188 198 177"))
    return f'  <g id="pose-work">\n' + "\n".join(parts) + "\n  </g>"


def ribbon(d, w=17, fill="url(#armGrad)"):
    return (f'      <path d="{d}" fill="none" stroke="#3d2b1f" stroke-width="{w + 4.6:.1f}" stroke-linecap="round"/>\n'
            f'      <path d="{d}" fill="none" stroke="{fill}" stroke-width="{w:.1f}" stroke-linecap="round"/>')


def pose_tangled() -> str:
    parts = ["      <!-- щупальца связались узлом: три ленты переплетены -->"]
    r1 = ("M 148 198 C 122 238 128 280 162 300 C 196 320 236 306 238 276 "
          "C 240 250 214 240 202 260 C 194 274 204 288 218 286")
    r2 = ("M 214 198 C 242 236 234 278 198 296 C 162 314 124 298 126 266 "
          "C 128 240 156 232 168 252 C 178 268 168 284 152 280")
    r3 = ("M 180 202 C 176 242 198 264 226 272 C 254 280 258 308 232 320 "
          "C 212 330 196 316 208 304")
    parts.append(ribbon(r1, 19, "url(#armGrad)"))
    parts.append(ribbon(r2, 19, "url(#armGradBack)"))
    parts.append(ribbon(r3, 18, "url(#armGrad)"))
    parts.append(HEAD)
    parts.append(brows("M 118 104 Q 140 102 162 94", "M 198 94 Q 220 102 242 104"))
    parts.append(EYES)
    parts.append(mouth("M 162 182 Q 169 175 176 182 Q 183 188 190 182"))
    parts.append("""    <g id="sweat">
      <path d="M 284 96 C 292 108 296 115 292 122 C 288 129 278 129 274 122 C 270 115 276 108 284 96 Z"
            fill="#d9f1ef" stroke="#3d2b1f" stroke-width="3"/>
    </g>""")
    return f'  <g id="pose-tangled">\n' + "\n".join(parts) + "\n  </g>"


def pose_stuck() -> str:
    parts = ["      <!-- одно щупальце прилипло к тяжёлому ящику -->"]
    cols = {"arm-1": "url(#armGradBack)", "arm-2": "url(#armGrad)", "arm-3": "url(#armGradBack)",
            "arm-4": "url(#armGrad)", "arm-5": "url(#armGradBack)", "arm-6": "url(#armGrad)",
            "arm-7": "url(#armGradBack)"}
    # нижние щупальца, кроме левого крайнего: оно тянется к ящику
    for idx, (ang, ln, bend, curl, cr) in enumerate(A.LOWER, start=1):
        if idx == 1:
            continue
        pts = A.tentacle_points(BASE, ang, ln * 0.94, bend, curl, cr, turns=1.05)
        parts.append(pose_arm(pts, 25, 4.0, cols[f"arm-{idx}"], A.SUCKERS, 1 if ang < 0 else -1))
    # натянутая рука к ящику (слева)
    stretched = [(150, 202), (121, 222), (98, 246), (86, 268), (84, 282)]
    parts.append(pose_arm(stretched, 27, 17, "url(#armGrad)", (0.45, 0.72), 1))
    # ящик
    parts.append("""      <g id="crate" transform="rotate(-4 71 293)">
        <ellipse cx="72" cy="338" rx="50" ry="7" fill="#3d2b1f" opacity="0.12"/>
        <rect x="30" y="252" width="82" height="82" rx="9" fill="#f3ead8" stroke="#3d2b1f" stroke-width="4.6"/>
        <path d="M 30 279 H 112 M 30 306 H 112" fill="none" stroke="#c9b48f" stroke-width="2.6"/>
        <path d="M 30 293 H 112" fill="none" stroke="#b45309" stroke-width="12" opacity="0.22"/>
        <g fill="#b45309" opacity="0.35" stroke="#3d2b1f" stroke-width="2.4">
          <rect x="35" y="257" width="17" height="17" rx="3"/>
          <rect x="90" y="257" width="17" height="17" rx="3"/>
          <rect x="35" y="312" width="17" height="17" rx="3"/>
          <rect x="90" y="312" width="17" height="17" rx="3"/>
        </g>
        <g fill="#7a6a58">
          <circle cx="43.5" cy="265.5" r="2"/><circle cx="98.5" cy="265.5" r="2"/>
          <circle cx="43.5" cy="320.5" r="2"/><circle cx="98.5" cy="320.5" r="2"/>
        </g>
      </g>""")
    # прилипшая ладонь/присоска на ящике
    parts.append("""      <g id="stuck-spot">
        <ellipse cx="110" cy="276" rx="10" ry="13" fill="#e3530f" stroke="#3d2b1f" stroke-width="3"/>
        <ellipse cx="110" cy="276" rx="4" ry="5.5" fill="#b8430f"/>
      </g>""")
    parts.append(HEAD)
    parts.append(brows("M 116 103 Q 136 104 160 114", "M 200 113 Q 224 104 244 103"))
    # глаза косят влево, к ящику
    parts.append("""    <g id="eyes-open">
      <ellipse cx="142" cy="139" rx="21" ry="23.5" fill="#fffdf7" stroke="#3d2b1f" stroke-width="3.4"/>
      <circle cx="136" cy="141" r="10" fill="#241d16"/>
      <circle cx="131.8" cy="136" r="4.2" fill="#ffffff"/>
      <ellipse cx="218" cy="139" rx="21" ry="23.5" fill="#fffdf7" stroke="#3d2b1f" stroke-width="3.4"/>
      <circle cx="212" cy="141" r="10" fill="#241d16"/>
      <circle cx="207.8" cy="136" r="4.2" fill="#ffffff"/>
    </g>""")
    parts.append(mouth("M 162 182 Q 180 176 198 182"))
    # пот усилия
    parts.append("""    <g id="sweat" fill="#d9f1ef" stroke="#3d2b1f" stroke-width="2.8">
      <path d="M 272 92 C 279 102 283 108 279 114 C 275 120 266 120 263 114 C 259 108 265 102 272 92 Z"/>
      <path d="M 292 116 C 297 123 300 127 297 131 C 294 135 288 135 286 131 C 283 127 287 123 292 116 Z"/>
    </g>""")
    return f'  <g id="pose-stuck">\n' + "\n".join(parts) + "\n  </g>"


DEFS = """  <defs>
    <linearGradient id="bodyGrad" x1="120" y1="46" x2="250" y2="214" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#14b8a6"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="armGrad" x1="180" y1="200" x2="180" y2="344" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#14b8a6"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="armGradBack" x1="180" y1="200" x2="180" y2="344" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#0f766e"/>
      <stop offset="1" stop-color="#115e59"/>
    </linearGradient>
    <linearGradient id="shine" x1="180" y1="90" x2="180" y2="340" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#5eead4" stop-opacity="0.55"/>
      <stop offset="0.55" stop-color="#5eead4" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#5eead4" stop-opacity="0.02"/>
    </linearGradient>
    <clipPath id="headClip">
      <path d="M 180 40 C 234 40 272 74 278 122 C 282 156 268 186 238 200 C 222 208 200 212 180 212 C 160 212 138 208 122 200 C 92 186 78 156 82 122 C 88 74 126 40 180 40 Z"/>
    </clipPath>
    <g id="head-base">
      <path d="M 180 40 C 234 40 272 74 278 122 C 282 156 268 186 238 200 C 222 208 200 212 180 212 C 160 212 138 208 122 200 C 92 186 78 156 82 122 C 88 74 126 40 180 40 Z"
            fill="url(#bodyGrad)" stroke="#3d2b1f" stroke-width="4.4" stroke-linejoin="round"/>
      <g clip-path="url(#headClip)">
        <ellipse cx="154" cy="78" rx="48" ry="27" transform="rotate(-28 154 78)" fill="#5eead4" opacity="0.32"/>
        <ellipse cx="180" cy="208" rx="92" ry="26" fill="#115e59" opacity="0.30"/>
      </g>
    </g>
  </defs>"""


def hidden(group_svg: str, gid: str) -> str:
    """Скрывает позу по умолчанию: в браузере видна только pose-wait, gen.py переключает."""
    return group_svg.replace(f'<g id="{gid}">', f'<g id="{gid}" display="none">', 1)


def build() -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" width="360" height="360" role="img" aria-label="Ося в разных позах: ждёт с часами, работает с восемью карточками-задачами, запутался в узле, прилип к тяжёлому ящику">
  <title>Ося: позы</title>
  <desc>Четыре состояния маскота. Каждая поза — отдельная группа с id, показывается по одной: pose-wait, pose-work, pose-tangled, pose-stuck.</desc>
{DEFS}

  <g id="poses" transform="translate(-8 -6)">
{pose_wait()}
{hidden(pose_work(), "pose-work")}
{hidden(pose_tangled(), "pose-tangled")}
{hidden(pose_stuck(), "pose-stuck")}
  </g>
</svg>
'''


if __name__ == "__main__":
    out = HERE / "poses.svg"
    out.write_text(build(), encoding="utf-8")
    print("wrote", out)
