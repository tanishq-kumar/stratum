"""What the logos of the rock and loom themes share: the shape of the letters, wires, and frames."""
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

W, UP = 800, 2


def inks(row):
    return np.array([[int(c[i : i + 2], 16) for i in (1, 3, 5)] for c in row.split()], float)


def paint(ramp, tone):
    t = np.clip(tone, 0, 1) * (len(ramp) - 1)
    i = np.minimum(t.astype(int), len(ramp) - 2)
    f = (t - i)[..., None]
    return ramp[i] * (1 - f) + ramp[i + 1] * f


class Logo:
    def __init__(self, height):
        self.h = height
        # What is see-through in the logo is not a letter, also inside the R and the A.
        shape = Image.open(Path(__file__).parent.parent / "logo-light.png").convert("RGBA").getchannel("A")
        self.letters = np.zeros((height * UP, W * UP), bool)
        self.letters[: 200 * UP] = np.asarray(shape.resize((W * UP, 200 * UP), Image.LANCZOS))[: height * UP] > 127
        self.yy, self.xx = np.mgrid[0 : height * UP, 0 : W * UP] / UP
        self.deep = distance_transform_edt(self.letters) / UP
        gy, gx = np.gradient(gaussian_filter(np.minimum(self.deep, 5.0), 1.6), 1 / UP)
        self.edge = -(gx * 0.45 + gy * 0.89)  # above 0 on sides that face down
        self.rgb = np.zeros((*self.letters.shape, 3)); self.alpha = np.zeros(self.letters.shape); self.born = np.zeros(self.letters.shape)

    def bottom(self, x):
        return max(np.nonzero(self.letters[:, int(x * UP)])[0], default=0) / UP

    def put(self, where, rgb, born=0.0, only=None):
        ys, xs, inside = where
        if only is not None: inside = inside & only[ys, xs]
        self.rgb[ys, xs][inside] = rgb[inside]
        self.alpha[ys, xs][inside] = 1
        self.born[ys, xs][inside] = np.broadcast_to(born, inside.shape)[inside]

    def wire(self, points, r):
        """For each straight part of a path: its window, and for each pixel how far it is across and along."""
        done = 0.0
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            m = r + 1
            ys = slice(max(int((min(ay, by) - m) * UP), 0), int((max(ay, by) + m) * UP) + 1)
            xs = slice(max(int((min(ax, bx) - m) * UP), 0), int((max(ax, bx) + m) * UP) + 1)
            px, py = self.xx[ys, xs] - ax, self.yy[ys, xs] - ay
            size = math.hypot(bx - ax, by - ay) or 1e-6
            vx, vy = (bx - ax) / size, (by - ay) / size
            along = np.clip(px * vx + py * vy, 0, size)
            across = px * -vy + py * vx
            far = np.hypot(px - along * vx, py - along * vy)
            yield (ys, xs, far < r), across, done + along, far, (vx, vy)
            done += size

    def save(self, folder, frames, first=350, step=45):
        """`frames` gives (rgb, alpha) for each picture. The last one is also the still logo."""
        out = []
        for rgb, alpha in frames:
            small = np.dstack([rgb * alpha[..., None], alpha * 255]).reshape(self.h, UP, W, UP, 4).mean((1, 3))
            cover = small[..., 3:] / 255
            small[..., :3] = np.where(cover > 0, small[..., :3] / np.maximum(cover, 1e-6), 0)
            out.append(Image.fromarray(np.clip(small, 0, 255).round().astype("uint8"), "RGBA"))
        folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
        out[-1].save(folder / "logo.png", optimize=True)
        out[0].save(folder / "logo.webp", save_all=True, append_images=out[1:], duration=[first] + [step] * (len(out) - 1), loop=1, quality=82, method=3)


def rounded(points, r):
    """The path with round corners."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        la, lc = math.dist(a, b), math.dist(b, c); k = min(r, la / 2, lc / 2)
        p = [b[i] + (a[i] - b[i]) * k / la for i in (0, 1)]; q = [b[i] + (c[i] - b[i]) * k / lc for i in (0, 1)]
        out += [tuple((1 - t) ** 2 * p[i] + 2 * t * (1 - t) * b[i] + t * t * q[i] for i in (0, 1)) for t in np.linspace(0, 1, 7)]
    return out + [points[-1]]


def noise(x, y, seed):
    grid = np.random.default_rng(seed).random((128, 128))
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    f, g = x - i, y - j
    f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
    at = lambda a, b: grid[a % 128, b % 128]
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
