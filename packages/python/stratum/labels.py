"""Collision-free edge label placement along routed polylines."""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class EdgeLabelBox:
    """Positioned bounding box and center point for an edge label."""

    x: float
    y: float
    width: float
    height: float
    cx: float
    cy: float


def _boxes_overlap(
    ax: float,
    ay: float,
    aw: float,
    ah: float,
    bx: float,
    by: float,
    bw: float,
    bh: float,
    margin: float = 2.0,
) -> bool:
    return (
        ax < bx + bw + margin
        and ax + aw + margin > bx
        and ay < by + bh + margin
        and ay + ah + margin > by
    )


def _polyline_midpoint(
    points: Sequence[tuple[float, float]],
) -> tuple[float, float, float, float]:
    """Return (mx, my, nx, ny) at the arc-length midpoint of a polyline, with unit normal."""
    if len(points) < 2:
        px, py = points[0] if points else (0.0, 0.0)
        return px, py, 0.0, -1.0

    seg_lens: list[float] = []
    total = 0.0
    for i in range(len(points) - 1):
        dx = points[i + 1][0] - points[i][0]
        dy = points[i + 1][1] - points[i][1]
        length = math.hypot(dx, dy)
        seg_lens.append(length)
        total += length

    if total <= 1e-9:
        px, py = points[0]
        return px, py, 0.0, -1.0

    half = total * 0.5
    acc = 0.0
    for i, seg_len in enumerate(seg_lens):
        if acc + seg_len >= half and seg_len > 1e-9:
            t = (half - acc) / seg_len
            x0, y0 = points[i]
            x1, y1 = points[i + 1]
            mx = x0 + (x1 - x0) * t
            my = y0 + (y1 - y0) * t
            nx = -(y1 - y0) / seg_len
            ny = (x1 - x0) / seg_len
            return mx, my, nx, ny
        acc += seg_len

    x0, y0 = points[-2]
    x1, y1 = points[-1]
    return (x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.0, -1.0


def place_edge_label(
    polyline: Sequence[tuple[float, float]],
    width: float,
    height: float,
    obstacles: Sequence[tuple[float, float, float, float]],
) -> EdgeLabelBox:
    """Place an edge label at the polyline midpoint, nudging along the normal if colliding."""
    mx, my, nx, ny = _polyline_midpoint(polyline)
    step = max(height * 0.65, 10.0)

    # Try center first, then alternating perpendicular offsets (+step, -step, +2*step, ...)
    offsets: list[float] = [0.0]
    for k in range(1, 9):
        offsets.append(k * step)
        offsets.append(-k * step)

    for off in offsets:
        cx = mx + nx * off
        cy = my + ny * off
        lx = cx - width * 0.5
        ly = cy - height * 0.5
        if not any(
            _boxes_overlap(lx, ly, width, height, ox, oy, ow, oh) for ox, oy, ow, oh in obstacles
        ):
            return EdgeLabelBox(x=lx, y=ly, width=width, height=height, cx=cx, cy=cy)

    lx = mx - width * 0.5
    ly = my - height * 0.5
    return EdgeLabelBox(x=lx, y=ly, width=width, height=height, cx=mx, cy=my)
