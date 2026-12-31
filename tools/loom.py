"""Draws the logo of the loom theme: woven letters, with loose threads that cross, and meet in small patches.

    uv run --with pillow --with numpy --with scipy python tools/loom.py
"""
import math

import numpy as np

from letters import Logo, inks, noise, paint, rounded

BLUE = inks("#10153a #1c2660 #2b3a8c #4a5aac #8391d0 #c3cbec")
WARM = inks("#6a2004 #a83a0a #d1551a #ea7a35 #f7a566 #ffd3ac")
logo = Logo(250)
x, y = logo.xx, logo.yy


def cloth(x, y, seed=0, cell=6.0):
    """One thread over, one under."""
    i, j = np.floor(x / cell), np.floor(y / cell)
    u, v = x / cell - i - 0.5, y / cell - j - 0.5
    over = (i + j) % 2 == 0
    across, along = np.where(over, u, v), np.where(over, v, u)
    slub = noise(np.where(over, i, j) * 1.7 + 50 * over, np.where(over, y, x) * 0.03, 11 + seed) - 0.5
    return 0.54 - 1.35 * across**2 - 0.62 * along**2 + np.where(over, 0.07, -0.05) + slub * 0.26 - 0.10 * across


tone = cloth(x, y) + np.clip(-logo.edge, -1, 1) * 0.20
hem = (logo.deep > 3.2) & (logo.deep < 5.4)
stitch = hem & (((x + y * 0.9) % 11) < 6.5)
logo.rgb[:] = paint(BLUE, np.where(stitch, 0.90, tone - 0.14 * hem)); logo.alpha[:] = logo.letters


def thread(points, ramp, r=3.0, start=0.0, speed=170.0):
    """A cord of two strands. A thin light line around it shows what is over and what is under."""
    path = rounded(points, 13)
    for halo in (True, False):
        for where, across, along, far, (vx, vy) in logo.wire(path, r + 1.5 if halo else r):
            when = start + along / speed
            if halo: logo.put(where, np.broadcast_to(np.array([243, 236, 220.0]), (*far.shape, 3)), when, only=~logo.letters); continue
            twist = ((along + across * 1.5) % 6.5) / 6.5
            logo.put(where, paint(ramp, 0.60 - 0.42 * (across / r) ** 2 - 0.16 * across / r * (vx - vy) - 0.34 * (abs(twist - 0.5) > 0.36)), when)
    return start + sum(math.dist(a, b) for a, b in zip(path, path[1:])) / speed


def patch(cx, cy, w, h, ramp, when):
    ys, xs = slice(int((cy - h) * 2), int((cy + h) * 2)), slice(int((cx - w) * 2), int((cx + w) * 2))
    dx, dy = abs(x[ys, xs] - cx), abs(y[ys, xs] - cy)
    inset = np.minimum(w - dx, h - dy)
    stitch = (inset > 1.6) & (inset < 3.4) & (((x[ys, xs] + y[ys, xs]) % 7) < 4)
    logo.put((ys, xs, (inset > 0)), paint(ramp, np.where(stitch, 0.95, cloth(x[ys, xs] - cx, y[ys, xs] - cy, 3, 5.0))), when)


def fray(px, py, ramp, when):
    for turn in (-0.5, 0.0, 0.45):
        end = (px + math.sin(turn) * 9, py + math.cos(turn) * 9)
        for where, across, along, far, _ in logo.wire([(px, py), end], 0.9): logo.put(where, paint(ramp, 0.55 + 0 * far), when + along / 170)


foot = lambda px: (px, logo.bottom(px) - 4)
ROW = 162, 206
# T: one thread, and two of what it leads to.
a = thread([foot(164), (164, ROW[0])], BLUE)
for px, out, ramp in ((120, 154, BLUE), (208, 174, WARM)):
    b = thread([(out, ROW[0]), (out, 184), (px, 184), (px, ROW[1])], ramp, start=a)
    patch(px, ROW[1], 19, 11, ramp, b); thread([(px, ROW[1] + 11), (px, ROW[1] + 21)], ramp, 2.2, b); fray(px, ROW[1] + 21, ramp, b + 0.06)
patch(164, ROW[0], 21, 12, BLUE, a)
# A: its two feet meet.
b = max(thread([foot(px), (px, 146), (cx, 146), (cx, ROW[0] + 12)], ramp) for px, cx, ramp in ((334, 370, BLUE), (420, 384, WARM)))
patch(377, ROW[0] + 14, 24, 12, BLUE, b); c = thread([(377, ROW[0] + 26), (377, 214)], BLUE, start=b); fray(377, 214, BLUE, c)
# M: its two feet cross once.
for px, to, ramp in ((758, 678, BLUE), (662, 738, WARM)):
    level = 150 if px == 662 else 174
    b = thread([foot(px), (px, level), (to, level), (to, ROW[1])], ramp, speed=210)
    patch(to, ROW[1], 21, 12, ramp, b); thread([(to, ROW[1] + 12), (to, ROW[1] + 22)], ramp, 2.2, b); fray(to, ROW[1] + 22, ramp, b + 0.06)
# S, T and U: loose ends.
for px, long, ramp in ((74, 24, WARM), (482, 38, BLUE), (580, 20, WARM)):
    top = foot(px); b = thread([top, (px, top[1] + long)], ramp, 2.4); fray(px, top[1] + long, ramp, b)

last = logo.born.max()
logo.save("themes/loom", ((logo.rgb, logo.alpha * (logo.born <= t)) for t in [0, *(last * np.linspace(0, 1, 26) ** 0.9), 9]))
