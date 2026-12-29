"""Draws pill.png and pill-hot.png: a box of the blood theme for the page around the graph, shaded like blood.js.

    uv run --with pillow python tools/pill.py

The first and last 24 pixels are the ends, and the 8 in the middle repeat.
"""
import math
from pathlib import Path

from PIL import Image

POOL = [(8, 6, 7), (52, 4, 14), (122, 10, 28), (220, 31, 58), (255, 104, 122), (246, 238, 226)]
STOP = [0.03, 0.17, 0.34, 0.60, 0.88, 1.08]
W, H = 56, 36
R = H / 2 * 0.86


def height(x, y):
    qx, qy = abs(x - W / 2) - W / 2 + R, abs(y - H / 2) - H / 2 + R
    d = math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - R
    k = min(max(-d / R, 0), 1)
    return math.sqrt(1 - (1 - k) ** 2) * R + 3 if d < 0 else 0


def high(x, y):
    return height(x, y) * 0.36 + sum(height(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))) * 0.16


def dot(m, light):
    size = math.hypot(*light)
    return max(sum(a * b for a, b in zip(m, light)) / size, 0)


def bayer(x, y):
    v = 0
    for i in range(3):
        v = v << 2 | ((x ^ y) >> i & 1) << 1 | y >> i & 1
    return (v + 0.5) / 64


for name, heat in (("pill", 0), ("pill-hot", 1)):
    image = Image.new("RGBA", (W, H))
    for x in range(W):
        for y in range(H):
            cx, cy = x + 0.5, y + 0.5
            if not height(cx, cy):
                continue
            # The y of the shader goes up.
            m = (-0.45 * (high(cx + 1, cy) - high(cx - 1, cy)), -0.45 * (high(cx, cy - 1) - high(cx, cy + 1)), 1)
            m = [v / math.hypot(*m) for v in m]
            lit = dot(m, (-0.30, 0.55, 0.78))
            tone = 0.10 + 0.84 * lit + dot(m, (-0.18, 0.62, 0.80)) ** 60 * 0.5
            tone = 0.62 + 0.52 * lit if heat else tone
            c = max([0] + [i for i in range(1, 5) if tone >= STOP[i]])
            t = (tone - STOP[c]) / (STOP[c + 1] - STOP[c])
            image.putpixel((x, y), (*POOL[c + 1 if t > bayer(x, H - 1 - y) else c], 255))
    image.quantize(16).save(Path(__file__).parent.parent / f"{name}.png", optimize=True)
