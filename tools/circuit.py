"""Draws the logo of the circuit theme: letters filled with traces that follow their shape, and lanes that lead to chips.

    uv run --with pillow --with numpy --with scipy python tools/circuit.py
"""
import math

import numpy as np

from letters import Logo, inks, paint

MASK = inks("#04140c #0a3320 #12593a #1b7d51 #35b87a #8df0bd")
LIVE = inks("#0a3320 #1b7d51 #35c47e #7df0b4 #d2ffe6 #ffffff")
GOLD = inks("#4a3208 #8a6312 #cf9a2a #f0c657 #ffe9a6 #fffdf0")
CHIP = inks("#0a0f0d #161e1a #232e28 #35443c #5b6f64 #a9bdb2")
logo = Logo(250)
x, y = logo.xx, logo.yy
SPEED = 175.0

# Traces run side by side along the edge of each letter, like the lanes of a bus.
lane = logo.deep % 5.6
trace = (lane > 1.5) & (lane < 4.4)
dull = np.zeros((*x.shape, 3)); bright = dull.copy(); alpha = logo.letters.astype(float); born = np.full(x.shape, 9.0)
shine = np.clip(-logo.edge, -1, 1) * 0.10
dull[:] = paint(MASK, np.where(trace, 0.60, 0.36) + shine); bright[:] = paint(LIVE, np.where(trace, 0.60, 0.20) + shine)
born[:] = np.where(logo.letters, x / 800 * 0.55 + (logo.deep // 5.6) * 0.05, 9)


def put(where, low, high, when):
    ys, xs, inside = where
    for pic, rgb in ((dull, low), (bright, high)): pic[ys, xs][inside] = np.broadcast_to(rgb, (*inside.shape, 3))[inside]
    alpha[ys, xs][inside] = 1; born[ys, xs][inside] = np.broadcast_to(when, inside.shape)[inside]


def run(points, start, r=1.7):
    for where, across, along, far, _ in logo.wire(points, r):
        put(where, paint(MASK, 0.62 + 0 * far), paint(LIVE, 0.62 + 0 * far), start + along / SPEED)
    return start + sum(math.dist(a, b) for a, b in zip(points, points[1:])) / SPEED


def via(px, py, when, r=4.6):
    ys, xs = slice(int((py - 7) * 2), int((py + 7) * 2)), slice(int((px - 7) * 2), int((px + 7) * 2))
    d = np.hypot(x[ys, xs] - px, y[ys, xs] - py)
    lit = 0.62 - 0.05 * (x[ys, xs] - px + y[ys, xs] - py)
    put((ys, xs, (d < r) & (d > r * 0.42)), paint(GOLD, lit * 0.62), paint(GOLD, lit), when)


def chip(cx, cy, w, h, when, pins=5):
    ys, xs = slice(int((cy - h - 6) * 2), int((cy + h + 6) * 2)), slice(int((cx - w - 6) * 2), int((cx + w + 6) * 2))
    dx, dy = x[ys, xs] - cx, y[ys, xs] - cy
    step = 2 * (w - 3) / pins
    leg = (abs(dx) < w - 3) & (((dx + w - 3) % step) > step * 0.28) & (((dx + w - 3) % step) < step * 0.72) & (abs(dy) < h + 4.5)
    metal = paint(GOLD, 0.58 - 0.10 * np.sign(dy)); put((ys, xs, leg), metal * 0.7, metal, when)
    body = (abs(dx) < w) & (abs(dy) < h); rim = np.minimum(w - abs(dx), h - abs(dy))
    tone = 0.42 + 0.34 * ((rim < 1.6) & ((dy < -h + 1.6) | (dx < -w + 1.6))) - 0.16 * ((rim < 1.6) & ((dy > h - 1.6) | (dx > w - 1.6)))
    tone = np.where(np.hypot(dx + w - 5.5, dy - h + 5.5) < 1.7, 0.16, tone)
    put((ys, xs, body), paint(CHIP, tone), paint(CHIP, tone), when)
    light = np.hypot(dx, dy) < 2.6  # a lamp that goes on when the signal arrives
    put((ys, xs, light), paint(MASK, 0.45 + 0 * dx), paint(LIVE, 0.92 - 0.10 * np.hypot(dx, dy)), when + 0.10)


foot = lambda px: (px, logo.bottom(px) - 1)
at = lambda px: px / 800 * 0.55
# T: a bus of three lanes to one chip, and one lane from there to each of two others.
top = 158
ends = max(run([foot(164 + k * 7), (164 + k * 7, top - 14)], at(164)) for k in (-1, 0, 1))
for px, out in ((112, 154), (216, 174)):
    turn = 1 if px > out else -1
    path = [(out, top + 12), (out, top + 19), (out + turn * 8, top + 27), (px - turn * 8, top + 27), (px, top + 35), (px, 200)]
    e = run(path, ends); chip(px, 210, 17, 9, e, 4)
    f = run([(px, 220), (px, 236)], e); via(px, 238, f)
chip(164, top, 24, 11, ends)
# A: both feet lead to one chip. The lanes turn together and stay apart.
ends = 0
for px, to in ((330, 364), (337, 371), (425, 391), (418, 384)):
    turn = 1 if to > px else -1; deep = {330: 146, 337: 139, 425: 146, 418: 139}[px]
    ends = max(ends, run([foot(px), (px, deep - 6), (px + turn * 6, deep), (to - turn * 6, deep), (to, deep + 6), (to, 172)], at(px)))
for px in (368, 386):
    f = run([(px, 194), (px, 214)], ends); via(px, 217, f)
chip(377, 184, 25, 11, ends)
# M: two lanes cross, so one of them dives through the board and comes back.
e = run([foot(662), (662, 140), (670, 148), (730, 148), (738, 156), (738, 200)], at(662)); chip(738, 210, 20, 9, e, 4)
f = run([(738, 220), (738, 236)], e); via(738, 238, f)
g = run([foot(758), (758, 164), (750, 172)], at(758)); via(747, 174, g); g = run([(727, 174), (690, 174), (682, 182), (682, 200)], g + 0.10); via(729, 174, g - 0.2)
chip(682, 210, 20, 9, g, 4); f = run([(682, 220), (682, 236)], g); via(682, 238, f)
# S, T and U end in a pad.
for px, long in ((70, 20), (482, 34), (474, 22), (580, 20)):
    p = foot(px); via(px, p[1] + long + 3, run([p, (px, p[1] + long)], at(px)))
via(490, foot(490)[1] + 25, run([foot(490), (490, foot(490)[1] + 22)], at(490)))

last = born[born < 8].max()


def frames():
    for t in [*np.linspace(-0.05, last + 0.12, 30), 20]:
        on = np.clip((t - born) / 0.07, 0, 1)[..., None]
        head = np.exp(-(((t - born) / 0.05) ** 2))[..., None] * 0.5  # the front of the signal is the brightest
        yield np.clip(dull * (1 - on) + bright * on + 255 * head * on * (alpha[..., None] > 0), 0, 255), alpha


logo.save("themes/circuit", frames())
