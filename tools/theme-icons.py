"""Draws themes/icons.png: rock, ice, loom, light, dark, blood and circuit, 20 pixels each, for the menu of themes.

    uv run --with pillow python tools/theme-icons.py
"""
from PIL import Image

INK = {"a": "#45210c", "b": "#8e5524", "c": "#d9902f", "d": "#f8d489", "e": "#6b5a40", "f": "#c4a578",
       "1": "#1c6792", "2": "#4fb3e8", "3": "#a5dbef", "4": "#ffffff",
       "p": "#3f4f9e", "q": "#8d9ad2", "r": "#d1551a", "s": "#f7a566",
       "u": "#0f3a25", "v": "#1f7a50", "w": "#4fcf92"}
ROCK = """
....................
.........dd.........
.......dddddd.......
.....dddddddddd.....
...dddddddddddddd...
.dddddddddddddddddd.
.ffddddddddddddddee.
.ffffddddddddddeeee.
...ffffddddddeeee...
.ccccffffddeeeecccc.
.bbccccfffeeeccccaa.
.bbbbccccfeccccaaaa.
...bbbbccccccaaaa...
.bbbbbbbbccaaaabbbb.
.aabbbbbbbaaabbbbaa.
.aaaabbbbbabbbbaaaa.
...aaaabbbbbbaaaa...
.....aaaabbaaaa.....
.......aaaaaa.......
.........aa.........
"""
ICE = """
....................
.........34.........
......3..34..3......
.......3.34.3.......
..3.....3343.....3..
..33.....34.....33..
...33.3..34..3.33...
.33333.3.34.3.33333.
.....333.34.333.....
.......333433.......
.......223322.......
.....222.23.222.....
.22222.2.23.2.22222.
...22.2..23..2.22...
..22.....23.....22..
..2.....2232.....2..
.......2.23.2.......
......2..23..2......
.........23.........
....................
"""


def chip():
    """A chip with four pins on each side, and a dot at the first one."""
    out = {}
    for k in range(4):
        for wide in (0, 1):
            for far in (1, 2, 3, 16, 17, 18):
                out[4 + k * 3 + wide + (k > 1), far] = out[far, 4 + k * 3 + wide + (k > 1)] = "d" if far in (1, 2, 16, 17) else "c"
    for a in range(4, 16):
        for b in range(4, 16):
            out[a, b] = "w" if a == 4 or b == 4 else "u" if a == 15 or b == 15 else "v"
    for a, b in ((6, 12), (7, 12), (6, 13), (7, 13)): out[a, b] = "4"
    return out


def loom():
    """Three threads over and under three others."""
    px = {}
    for band in range(3):
        for along in range(1, 19):
            for wide in range(4):
                lo = 2 + band * 6 + wide
                edge = wide in (0, 3)
                px.setdefault((along, lo), []).append(("h", band, "p" if edge else "q"))
                px.setdefault((lo, along), []).append(("v", band, "r" if edge else "s"))
    out = {}
    for (x, y), found in px.items():
        if len(found) == 1: out[x, y] = found[0][2]; continue
        h, v = sorted(found)
        out[x, y] = (h if (h[1] + v[1]) % 2 == 0 else v)[2]
    return out


sheet = Image.new("RGBA", (140, 20))
for i, art in enumerate((ROCK, ICE, loom, None, None, None, chip)):
    if art is None: continue
    dots = art() if callable(art) else {(x, y): c for y, row in enumerate(art.strip().split("\n")) for x, c in enumerate(row) if c != "."}
    for (x, y), c in dots.items():
        sheet.putpixel((20 * i + x, y), (*(int(INK[c][k : k + 2], 16) for k in (1, 3, 5)), 255))
sheet.paste(Image.open("icons.png").convert("RGBA").crop((140, 0, 200, 20)), (60, 0))
sheet.save("themes/icons.png")
