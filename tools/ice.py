"""Draws the logo of the ice theme: letters of cracked ice, and crystals that grow out of them as a layered graph.

    uv run --with pillow --with numpy python tools/ice.py
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image

RAMP = np.array([[10, 42, 64], [28, 96, 136], [61, 156, 200], [125, 208, 238], [196, 238, 251], [255, 255, 255]], float)
W, H, UP = 800, 250, 2
OUT = Path("themes/ice")


def paint(tone):
    t = np.clip(tone, 0, 1) * 5
    i = np.minimum(t.astype(int), 4)
    f = (t - i)[..., None]
    return RAMP[i] * (1 - f) + RAMP[i + 1] * f


# The letters: the still logo, without its paper.
src = np.asarray(Image.open("logo-light.png").convert("RGB").resize((W * UP, 200 * UP), Image.LANCZOS), float)
red = np.clip((src[..., 0] - np.minimum(src[..., 1], src[..., 2])) / 70, 0, 1)
paper = np.abs(src - src[0, 0]).sum(-1) < 46
seen = np.zeros(paper.shape, bool)
seen[0] = seen[-1] = True
while True:  # paper that is connected to the edge
    n = seen.copy()
    n[1:] |= seen[:-1]; n[:-1] |= seen[1:]; n[:, 1:] |= seen[:, :-1]; n[:, :-1] |= seen[:, 1:]
    n &= paper
    if (n == seen).all(): break
    seen = n
letters = np.zeros((H * UP, W * UP), bool)
letters[: 200 * UP] = ~seen
light = np.zeros((H * UP, W * UP))
light[: 200 * UP] = src @ [0.5, 0.3, 0.2] / 255
yy, xx = np.mgrid[0 : H * UP, 0 : W * UP] / UP
bottom = lambda x: max(np.nonzero(letters[:, int(x * UP)])[0], default=0) / UP

# Letters break into flat faces along the three directions of ice.
rng = np.random.default_rng(12)
seeds = np.stack([rng.uniform(0, W, 420), rng.uniform(0, 140, 420)], 1)
first = np.full(xx.shape, 1e9); second = first.copy(); face = np.zeros(xx.shape, int)
for i, (sx, sy) in enumerate(seeds):
    dx, dy = xx - sx, yy - sy
    d = np.maximum(np.maximum(abs(dx), abs(dx * 0.5 + dy * 0.866)), abs(dx * 0.5 - dy * 0.866))
    near = d < first
    second = np.where(near, first, np.minimum(second, d)); first = np.where(near, d, first); face = np.where(near, i, face)
shade = rng.uniform(-0.17, 0.20, len(seeds))[face]
tone = 0.30 + 0.62 * light + shade + 0.24 * (second - first < 0.9)
rgb, alpha, born = paint(tone), letters.astype(float), np.zeros(xx.shape)

LIGHT = np.array([-0.45, -0.89])


def needle(a, b, r0, r1, start, stop):
    """Two flat sides, one in the light. It gets thinner to its end."""
    a, b = np.array(a, float), np.array(b, float)
    v = b - a; size = np.hypot(*v); v /= size
    px, py = xx - a[0], yy - a[1]
    t = np.clip((px * v[0] + py * v[1]) / size, 0, 1)
    side = px * -v[1] + py * v[0]
    r = r0 + (r1 - r0) * t
    inside = (abs(side) < r) & (px * v[0] + py * v[1] > -r) & (px * v[0] + py * v[1] < size + r)
    lit = np.where(side > 0, 1, -1) * (np.array([-v[1], v[0]]) @ LIGHT)
    put(inside, 0.58 + 0.27 * lit + 0.30 * (abs(side) < 0.55), start + (stop - start) * t)


def crystal(x, y, r, start):
    """A hexagon with six faces around a flat top."""
    dx, dy = xx - x, yy - y
    d = np.maximum(np.maximum(abs(dx), abs(dx * 0.5 + dy * 0.866)), abs(dx * 0.5 - dy * 0.866))
    k = np.round(np.arctan2(dy, dx) / (math.pi / 3)) * math.pi / 3
    tone = 0.58 + 0.36 * (np.cos(k) * LIGHT[0] + np.sin(k) * LIGHT[1])
    tone = np.where(d < r * 0.52, 0.86, tone) + 0.22 * (abs(d - r * 0.52) < 0.6)
    put(d < r, tone, start + 0.05 * d / r)


def put(inside, tone, when):
    global rgb
    rgb = np.where(inside[..., None], paint(tone), rgb)
    alpha[inside] = 1
    born[inside] = np.broadcast_to(when, inside.shape)[inside]


# Each plant: x of its root, how big it is, and wires between (column, layer). Layers go down, as in a real layout.
PLANTS = [
    (70, 0.72, [((0, 1), (1, 2))]),
    (164, 1.0, [((0, 1), (-1, 2)), ((0, 1), (1, 2)), ((1, 2), (0, 3)), ((-1, 2), (0, 3)), ((1, 2), (2, 3)), ((-1, 2), (-2, 3))]),
    (424, 0.84, [((0, 1), (-1, 2)), ((0, 1), (1, 2)), ((-1, 2), (0, 3)), ((1, 2), (0, 3))]),
    (560, 0.62, []),
    (668, 0.92, [((0, 1), (1, 2)), ((1, 2), (0, 3)), ((1, 2), (2, 3)), ((0, 1), (-1, 2))]),
]
SIZE = {(1, 1): 12.5, (1, 2): 10.5, (1, 3): 8.5}
LEVEL = max(bottom(x) for x in range(20, 730, 6))


def frost(a, b, r, start, stop):
    """A wire with side needles. They lean forward at 60 degrees, and get shorter to its end."""
    (x0, y0), (x1, y1) = a, b
    size = math.hypot(x1 - x0, y1 - y0); angle = math.atan2(y1 - y0, x1 - x0)
    for f in np.arange(0.36, 0.78, 6.5 / size):
        for turn in (-1, 1):
            long = 7.5 * (1.15 - f) * (1 if turn > 0 else 0.8) + 1.5
            way = angle + turn * math.pi / 3
            p = (x0 + (x1 - x0) * f, y0 + (y1 - y0) * f)
            needle(p, (p[0] + math.cos(way) * long, p[1] + math.sin(way) * long), 1.1, 0.5, start + (stop - start) * f, start + (stop - start) * f + 0.08)
    needle(a, b, r, r * 0.8, start, stop)


# Small shards hang from every letter, so the plants are not alone.
for x in list(range(28, 104, 11)) + list(range(148, 180, 9)) + list(range(222, 246, 9)) + list(range(288, 330, 10)) + list(range(400, 438, 9)) + list(range(466, 496, 9)) + list(range(548, 606, 10)) + list(range(650, 678, 8)) + list(range(744, 770, 8)):
    y = bottom(x)
    if y < LEVEL - 14: continue
    long = rng.choice([4, 7, 11, 16], p=[0.3, 0.35, 0.25, 0.1]); lean = rng.uniform(-0.25, 0.25)
    needle((x, y - 5), (x + lean * long, y + long), 3.0, 0.3, 0.02, 0.25)

STEP = 0.24
for number, (root, big, wires) in enumerate(PLANTS):
    top = bottom(root) - 4
    late = [0.12, 0.0, 0.10, 0.22, 0.05][number]
    at = lambda c, l: (root + c * 30.0 * big, LEVEL + 19 * big + (l - 1) * 34.64 * big)
    begin = lambda l: late + (l - 1) * STEP + 0.17
    for lean, long in ((-9, 13), (8, 15), (-4, 19), (4, 11)):  # the cluster it grows from
        needle((root + lean * 0.5, top), (root + lean * big * 1.2, top + long * big + 4), 3.6 * big, 0.5, late, late + 0.15)
    needle((root, top), at(0, 1), 4.0 * big, 3.0 * big, late, begin(1))
    for a, b in wires: frost(at(*a), at(*b), 2.9 * big, begin(a[1]), begin(b[1]))
    ends = {(0, 1), *(b for _, b in wires)} - {a for a, _ in wires}
    for c, l in sorted({(0, 1), *(b for _, b in wires)}, key=lambda q: q[1]):
        x, y = at(c, l)
        if (c, l) in ends:
            for turn, long in ((-0.55, 11), (0.55, 11), (0, 23)):
                needle((x, y), (x + math.sin(turn) * long * big * 1.3, y + math.cos(turn) * long * big * 1.3), 2.8 * big, 0.3, begin(l), begin(l) + 0.12)
        crystal(x, y, SIZE[1, l] * big, begin(l))


def frame(t):
    a = alpha * (born <= t)
    pic = np.dstack([rgb * a[..., None], a * 255])
    small = pic.reshape(H, UP, W, UP, 4).mean((1, 3))
    cover = small[..., 3:] / 255
    small[..., :3] = np.where(cover > 0, small[..., :3] / np.maximum(cover, 1e-6), 0)
    return Image.fromarray(np.clip(small, 0, 255).round().astype("uint8"), "RGBA")


OUT.mkdir(parents=True, exist_ok=True)
last = born.max()
frame(9).save(OUT / "logo.png", optimize=True)
frames = [frame(-1 if i == 0 else 0)for i in range(1)] + [frame(last * (i / 27) ** 0.9) for i in range(1, 28)] + [frame(9)]
frames[0].save(OUT / "logo.webp", save_all=True, append_images=frames[1:], duration=[350] + [48] * 28, loop=1, quality=82, method=4)
