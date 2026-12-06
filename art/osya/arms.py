#!/usr/bin/env python3
"""Smooth tapered octopus arms for Osya, generated as filled SVG paths."""
from __future__ import annotations
import math


def catmull(pts, per_seg=10):
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(i - 1, 0)]; p1 = pts[i]
        p2 = pts[i + 1]; p3 = pts[min(i + 2, n - 1)]
        for k in range(per_seg):
            t = k / per_seg
            t2, t3 = t * t, t * t * t
            out.append((
                0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
                       (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
                       (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
                       (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
                       (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)))
    out.append(pts[-1])
    return out


def tentacle_points(base, angle_deg, length, bend, curl, curl_r, turns, per_seg=10):
    a = math.radians(angle_deg)
    dx, dy = math.sin(a), math.cos(a)
    bx, by = math.cos(a), -math.sin(a)
    raw = []
    for i in range(13):
        t = i / 12
        r = length * t
        k = bend * t * t
        raw.append((base[0] + dx * r + bx * k, base[1] + dy * r + by * k))
    line = catmull(raw, per_seg=3)
    end = line[-1]
    tx, ty = end[0] - line[-3][0], end[1] - line[-3][1]
    ln = math.hypot(tx, ty) or 1.0
    tx, ty = tx / ln, ty / ln
    nx, ny = -ty * curl, tx * curl
    cx, cy = end[0] + nx * curl_r, end[1] + ny * curl_r
    start = math.atan2(end[1] - cy, end[0] - cx)
    spiral = []
    steps = 26
    for i in range(1, steps + 1):
        f = i / steps
        th = start + curl * turns * 2 * math.pi * f
        rad = curl_r * (1 - 0.82 * f)
        spiral.append((cx + rad * math.cos(th), cy + rad * math.sin(th)))
    return line + spiral


def widths(n, w0, w1, power=1.35):
    return [w1 + (w0 - w1) * (1 - i / (n - 1)) ** power for i in range(n)]


def arm(pts, w0, w1, suckers=(), side=-1):
    line = catmull(pts, 4)
    n = len(line)
    ws = widths(n, w0, w1)
    left, right, tangents = [], [], []
    for i in range(n):
        if i == 0:
            ddx, ddy = line[1][0] - line[0][0], line[1][1] - line[0][1]
        elif i == n - 1:
            ddx, ddy = line[-1][0] - line[-2][0], line[-1][1] - line[-2][1]
        else:
            ddx, ddy = line[i + 1][0] - line[i - 1][0], line[i + 1][1] - line[i - 1][1]
        ln = math.hypot(ddx, ddy) or 1.0
        nx, ny = -ddy / ln, ddx / ln
        tangents.append((ddx / ln, ddy / ln))
        h = ws[i] / 2
        left.append((line[i][0] + nx * h, line[i][1] + ny * h))
        right.append((line[i][0] - nx * h, line[i][1] - ny * h))
    cx, cy = line[-1]
    h = ws[-1] / 2
    tx, ty = tangents[-1]
    nx, ny = -ty, tx
    cap = []
    for k in range(1, 8):
        ang = math.pi * k / 8
        cap.append((cx + (nx * math.cos(ang) + tx * math.sin(ang)) * h,
                    cy + (ny * math.cos(ang) + ty * math.sin(ang)) * h))
    poly = left + cap + right[::-1]
    d = "M " + " L ".join(f"{p[0]:.1f} {p[1]:.1f}" for p in poly) + " Z"
    circles = []
    for s in suckers:
        i = int(round(s * (n - 1)))
        px, py = line[i]
        hh = ws[i] / 2
        r = max(2.1, ws[i] * 0.19)
        ox = -tangents[i][1] * side * (hh - r - 1.2)
        oy = tangents[i][0] * side * (hh - r - 1.2)
        circles.append((px + ox, py + oy, r))
    return d, circles


# (angle from vertical, length, bend, curl direction, curl radius)
LOWER = [
    (-54, 130, -7, -1, 15),
    (-36, 118, 6, -1, 12),
    (-18, 102, -5, -1, 11),
    (0, 120, -9, +1, 15),
    (+18, 102, 5, +1, 11),
    (+36, 118, -6, +1, 12),
    (+54, 130, 7, +1, 15),
]
SUCKERS = (0.22, 0.34, 0.46, 0.58, 0.70)
BASE = (180, 202)

ARMS = {}
for idx, (ang, ln, bend, curl, cr) in enumerate(LOWER, start=1):
    pts = tentacle_points(BASE, ang, ln, bend, curl, cr, turns=1.05)
    w0 = 26 if abs(ang) < 40 else 24
    side = 1 if ang < 0 else -1
    ARMS[f"arm-{idx}"] = (pts, w0, 3.8, SUCKERS, side)

RAISED = [(244, 186), (276, 178), (304, 158), (320, 130), (322, 104), (308, 88), (290, 92),
          (284, 108), (296, 120), (310, 114)]
ARMS["arm-8"] = (RAISED, 23, 3.8, (0.20, 0.36, 0.50, 0.62), +1)


def arm_svg(arm_id, out_id, fill):
    pts, w0, w1, suckers, side = ARMS[arm_id]
    d, circles = arm(pts, w0, w1, suckers, side)
    cx, cy = BASE if arm_id != "arm-8" else (244, 186)
    line = catmull(pts, 4)
    hl = line[2:int(len(line) * 0.58)]
    hd = "M " + " L ".join(f"{p[0]:.1f} {p[1]:.1f}" for p in hl)
    out = [f'        <g id="{out_id}" transform="rotate(0 {cx:.0f} {cy:.0f})">',
           f'          <path d="{d}" fill="{fill}" stroke="#3d2b1f" stroke-width="3.6" stroke-linejoin="round"/>',
           f'          <path d="{hd}" fill="none" stroke="url(#shine)" stroke-width="4.4" stroke-linecap="round"/>']
    for x, y, r in circles:
        out.append(f'          <circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="#e3530f"/>')
    out.append('        </g>')
    return "\n".join(out)
