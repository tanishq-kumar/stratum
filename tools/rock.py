"""Draws the logo of the rock theme: letters cut out of one piece of rock, with one vein of ore behind the whole word.

    uv run --with pillow --with numpy --with scipy python tools/rock.py
"""
import numpy as np

from letters import W, Logo, inks, noise, paint, rounded

ROCK = inks("#1c130a #453220 #7a5a38 #ab8556 #d3b586 #f3e3bd")
ORE = inks("#1c0d04 #45210c #7a4119 #a8622a #cc8a48 #eec088")
GOLD = inks("#5a2c02 #b0640a #eb9c1c #ffc845 #ffe794 #fffbe8")
logo = Logo(200)
x, y = logo.xx, logo.yy

# Beds, bent a little, and moved by a fault through the A.
side = (x + y * 0.45 > 405).astype(float)
bed = y + (noise(x * 0.011, y * 0 + 3, 1) - 0.5) * 34 + (noise(x * 0.05, y * 0.05, 2) - 0.5) * 5 + side * 9 + x * 0.03
row = np.floor(bed / 10.5 + noise(np.floor(bed / 21), y * 0 + 1, 3) * 0.8).astype(int)
tones = np.random.default_rng(21).uniform(0.36, 0.70, 64)
tone = tones[row % 64] + (noise(x * 0.25, bed * 1.1, 4) - 0.5) * 0.16
tone += np.where(np.random.default_rng(5).random(64)[row % 64] > 0.7, 0.18 * (noise(x * 0.6, y * 0.6, 6) > 0.72), 0)
tone -= 0.38 * np.exp(-((x + y * 0.45 - 405 + (noise(y * 0.12, y * 0, 7) - 0.5) * 7) ** 2) / 3)
tone += np.clip(-logo.edge, -1, 1) * 0.34  # the cut edge catches light from above
logo.rgb[:] = paint(ROCK, tone); logo.alpha[:] = logo.letters

# The vein is a layered graph, from left to right.
B = {"a": (40, 74), "b": (164, 34), "c": (164, 96), "d": (262, 30), "e": (262, 92), "f": (372, 62), "g": (494, 38), "h": (494, 96), "i": (562, 66), "j": (662, 34), "k": (662, 98), "l": (754, 66)}
WIRES = "ab ac bd be ce df ef fg fh gi hi ij ik jl kl".split()
dull, bright = logo.rgb.copy(), logo.rgb.copy()
born = np.full(x.shape, 9.0)
LIGHT = np.array([-0.45, -0.89])


def ore(where, tone, when):
    ys, xs, inside = where
    inside = inside & (logo.deep[ys, xs] > 0)
    grain = (noise(x[ys, xs] * 0.8, y[ys, xs] * 0.8, 8) - 0.5) * 0.24
    dull[ys, xs][inside] = paint(ORE, tone * 0.72 + grain)[inside]
    bright[ys, xs][inside] = paint(GOLD, tone + grain)[inside]
    born[ys, xs][inside] = np.broadcast_to(when, inside.shape)[inside]


for a, b in WIRES:
    (ax, ay), (bx, by) = B[a], B[b]
    mid = bx - 30 if (a + b) in ("be", "fg", "fh", "jl", "kl") else ax + 34
    path = rounded([(ax, ay), (mid, ay), (mid, by), (bx, by)], 11) if ay != by else [(ax, ay), (bx, by)]
    # A vein is never straight, and never even.
    fine = [(px + 2.2 * np.sin(px * 0.09 + py * 0.05), py + 2.4 * np.sin(px * 0.07 + 1.3) + 1.2 * np.sin(px * 0.21 + py * 0.11)) for p, q in zip(path, path[1:]) for px, py in ((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in np.linspace(0, 1, 9)[:-1])] + [path[-1]]
    total = sum(np.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(fine, fine[1:]))
    for where, across, along, far, (vx, vy) in logo.wire(fine, 2.7):
        n = np.clip(across / 2.7, -1, 1)
        lit = n * (-vy * LIGHT[0] + vx * LIGHT[1])
        ore(where, 0.55 + 0.42 * lit, (ax + (bx - ax) * along / total) / W)
for px, py in B.values():
    ys, xs = slice(max(int((py - 14) * 2), 0), int((py + 14) * 2)), slice(max(int((px - 16) * 2), 0), int((px + 16) * 2))
    dx, dy = x[ys, xs] - px, y[ys, xs] - py
    way = np.arctan2(dy, dx); k = np.round(way / (np.pi / 3.5)) * np.pi / 3.5
    r = 8.6 + 1.8 * np.sin(way * 3 + px) + np.sin(way * 5 + py)
    d = np.hypot(dx / 1.12, dy)
    ore((ys, xs, d < r), np.where(d < r * 0.42, 0.80, 0.55 + 0.36 * (np.cos(k) * LIGHT[0] + np.sin(k) * LIGHT[1])), px / W + 0.02 * d / r)


def frames():
    for t in [*np.linspace(-0.12, 1.12, 28), 2]:
        glow = np.clip((t - born) / 0.10, 0, 1)[..., None]
        yield dull * (1 - glow) + bright * glow, logo.alpha


logo.save("themes/rock", frames())
