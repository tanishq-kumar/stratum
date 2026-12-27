"""Collision-free edge label placement along routed polylines.

``packages/js/src/labels.mjs`` mirrors this module operation for operation, so that both give
the same positions. Change them together.
"""

from __future__ import annotations

import itertools
import math
import numbers
import re
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

# Clear space kept between a label and a node or another label.
_MARGIN = 2.0

# Blocked places that overlap by less than this only touch: it is a rounding error.
_TOUCH = 1e-9

# Estimated size of label text in a box: per character, per line, and around them.
_CHAR_WIDTH = 7.2
_LINE_HEIGHT = 14.0
_LINE_BREAK = re.compile(r"\r\n|\r|\n")

_Point = tuple[float, float]
_Segment = tuple[float, float, float, float]
_Box = tuple[float, float, float, float]


@dataclass(frozen=True, slots=True)
class EdgeLabelBox:
    """Positioned bounding box and center point for an edge label."""

    x: float
    y: float
    width: float
    height: float
    cx: float
    cy: float

    def as_dict(self) -> dict[str, float]:
        """Return the box in the form used in layout results."""
        return {
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "height": self.height,
            "cx": self.cx,
            "cy": self.cy,
        }


def _dimension(value: object, fallback: float) -> float:
    if value is None:
        return fallback
    size = float(value)  # type: ignore[arg-type]
    return size if math.isfinite(size) and size >= 0.0 else 0.0


def _number_text(value: numbers.Real) -> str:
    """Write a number the way JavaScript's ``String()`` does."""
    if isinstance(value, numbers.Integral) and abs(int(value)) < 2**53:
        return str(int(value))
    number = float(value)
    if math.isnan(number):
        return "NaN"
    if math.isinf(number):
        return "Infinity" if number > 0 else "-Infinity"
    if number == 0.0:
        return "0"
    shortest = repr(number)
    if 1e-6 <= abs(number) < 1e21:
        text = format(Decimal(shortest), "f")
        return text.rstrip("0").rstrip(".") if "." in text else text
    mantissa, exponent = shortest.split("e")
    return f"{mantissa.removesuffix('.0')}e{int(exponent):+d}"


def label_text(label: object) -> str | None:
    """Return the text of a label. Only strings and numbers are labels; booleans are not."""
    if isinstance(label, str):
        return label
    if isinstance(label, numbers.Real) and not isinstance(label, bool):
        return _number_text(label)
    return None


def label_lines(text: str) -> list[str]:
    """Split label text at its line breaks."""
    return _LINE_BREAK.split(text)


def label_size(label: object, width: object, height: object) -> tuple[float, float] | None:
    """Return the label box size of an edge, or ``None`` if it has no label.

    A missing width is estimated from the longest line of the text and a missing height from
    the number of lines. Non-finite and negative sizes count as zero.
    """
    text = label_text(label)
    if text is None and width is None:
        return None
    lines = label_lines(text or "")
    longest = max(len(line) for line in lines)
    return (
        _dimension(width, max(24.0, longest * _CHAR_WIDTH + 12.0)),
        _dimension(height, 6.0 + _LINE_HEIGHT * len(lines)),
    )


def _midpoint(segments: Sequence[_Segment]) -> _Point | None:
    """Return the point halfway along the segments, or ``None`` if they have no length."""
    lengths: list[float] = []
    total = 0.0
    for x0, y0, x1, y1 in segments:
        dx = x1 - x0
        dy = y1 - y0
        length = math.sqrt(dx * dx + dy * dy)
        lengths.append(length)
        total += length
    if not total > 1e-9:
        return None
    half = total * 0.5
    acc = 0.0
    for (x0, y0, x1, y1), length in zip(segments, lengths, strict=True):
        if acc + length >= half and length > 1e-9:
            t = (half - acc) / length
            return x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        acc += length
    return segments[-1][2], segments[-1][3]


def _clip(segments: Sequence[_Segment], lo: float, hi: float, axis: int) -> list[_Segment]:
    """Keep the parts of the segments whose ``axis`` coordinate is between ``lo`` and ``hi``."""
    out: list[_Segment] = []
    for segment in segments:
        x0, y0, x1, y1 = segment
        a = segment[axis]
        b = segment[axis + 2]
        if a == b:
            if lo <= a <= hi:
                out.append(segment)
            continue
        t0 = (lo - a) / (b - a)
        t1 = (hi - a) / (b - a)
        if t0 > t1:
            t0, t1 = t1, t0
        t0 = max(t0, 0.0)
        t1 = min(t1, 1.0)
        if t1 > t0:
            dx = x1 - x0
            dy = y1 - y0
            out.append((x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1))
    return out


def _nearest_free(start: float, blocked: list[tuple[float, float]]) -> float:
    """Return the value closest to ``start`` outside every open interval in ``blocked``."""
    blocked.sort()
    merged: list[tuple[float, float]] = []
    for lo, hi in blocked:
        if merged and lo < merged[-1][1] - _TOUCH:
            merged[-1] = (merged[-1][0], max(merged[-1][1], hi))
        else:
            merged.append((lo, hi))
    for lo, hi in merged:
        if lo < start < hi:
            return hi if hi - start <= start - lo else lo
    return start


def _slide(
    origin: Sequence[float],
    size: Sequence[float],
    axis: int,
    obstacles: Sequence[tuple[float, float, float, float]],
) -> float:
    """Return the closest free ``axis`` position for a box of ``size`` at ``origin``."""
    other = 1 - axis
    blocked: list[tuple[float, float]] = []
    for box in obstacles:
        if (
            origin[other] < box[other] + box[other + 2] + _MARGIN
            and origin[other] + size[other] + _MARGIN > box[other]
        ):
            lo = box[axis] - size[axis] - _MARGIN
            hi = box[axis] + box[axis + 2] + _MARGIN
            if lo < hi:
                blocked.append((lo, hi))
    return _nearest_free(origin[axis], blocked)


def place_edge_label(
    polyline: Sequence[tuple[float, float]],
    width: float,
    height: float,
    obstacles: Sequence[tuple[float, float, float, float]],
    *,
    vertical: bool = False,
    gap: tuple[float, float] | None = None,
    across: float | None = None,
) -> EdgeLabelBox:
    """Place an edge label beside its polyline, clear of the obstacles.

    ``vertical`` is true for DOWN and UP layouts. ``gap`` bounds, on the flow axis, the space
    between the two layers that holds the label: the label is centered in it, level with the
    part of the line that crosses it. A label that collides moves across the flow to the
    nearest free place, so it stays in its gap. Without a gap it goes to the middle of the line
    and may move along either axis, whichever is shorter. A self-loop (a line that ends where
    it starts) moves across the flow only, which is away from its node. ``across`` replaces
    where the label starts across the flow.
    """
    flow = 1 if vertical else 0
    cross = 1 - flow
    points = list(polyline) or [(0.0, 0.0)]
    segments = [(*a, *b) for a, b in itertools.pairwise(points)]

    middle: _Point | None = None
    if gap is not None:
        middle = _midpoint(_clip(segments, gap[0], gap[1], flow))
    if middle is None:
        middle = _midpoint(segments) or points[0]

    size = (width, height)
    center = [middle[0], middle[1]]
    if gap is not None:
        center[flow] = (gap[0] + gap[1]) * 0.5
    if across is not None:
        center[cross] = across
    flow_start = center[flow] - size[flow] * 0.5
    cross_start = center[cross] - size[cross] * 0.5

    origin = [0.0, 0.0]
    origin[flow] = flow_start
    origin[cross] = cross_start
    axis = cross
    free = _slide(origin, size, cross, obstacles)
    if gap is None and points[0] != points[-1]:
        along = _slide(origin, size, flow, obstacles)
        if abs(along - flow_start) < abs(free - cross_start):
            axis, free = flow, along
    if free != origin[axis]:
        origin[axis] = free
        center[axis] = free + size[axis] * 0.5
    return EdgeLabelBox(
        x=origin[0], y=origin[1], width=width, height=height, cx=center[0], cy=center[1]
    )


@dataclass(frozen=True, slots=True)
class EdgeLabel:
    """A label to place on the line of its edge. See ``place_edge_label``.

    The last two fields are for graphs with containers. ``across`` bounds, across the flow, the
    container that the gap belongs to. ``nodes`` replaces the nodes the label has to stay clear
    of, because the containers around an edge are not in its way. Labels can share one such list.
    """

    polyline: Sequence[tuple[float, float]]
    width: float
    height: float
    gap: tuple[float, float] | None
    across: tuple[float, float] | None = None
    nodes: Sequence[_Box] | None = None


def _spread(
    labels: Sequence[tuple[float, float]], across: tuple[float, float] | None = None
) -> list[float]:
    """Centers for ``(wanted center, size)`` labels in a row, in the order of what they want.

    They keep ``_MARGIN`` apart and move as little as possible: labels that touch share the shift.
    With ``across`` they stay inside that range, if it has room for all of them.
    """
    order = sorted(range(len(labels)), key=lambda i: labels[i][0])
    offsets: list[float] = []
    blocks: list[tuple[float, int]] = []  # (sum of shifted wishes, count)
    offset = 0.0
    for k, i in enumerate(order):
        want, size = labels[i]
        if k > 0:
            offset += (labels[order[k - 1]][1] + size) * 0.5 + _MARGIN
        offsets.append(offset)
        total = want - offset
        count = 1
        while blocks and blocks[-1][0] / blocks[-1][1] > total / count:
            last_total, last_count = blocks.pop()
            total = last_total + total
            count += last_count
        blocks.append((total, count))
    least, most = -math.inf, math.inf
    if across is not None:
        least = across[0] + labels[order[0]][1] * 0.5
        most = across[1] - labels[order[-1]][1] * 0.5 - offsets[-1]
    centers = [0.0] * len(labels)
    k = 0
    for total, count in blocks:
        shift = max(min(total / count, most), least)
        for _ in range(count):
            centers[order[k]] = shift + offsets[k]
            k += 1
    return centers


def place_edge_labels(
    labels: Sequence[EdgeLabel],
    nodes: Sequence[tuple[float, float, float, float]],
    *,
    vertical: bool = False,
) -> list[EdgeLabelBox]:
    """Place the labels of a graph, clear of its nodes and of each other.

    Labels in the same gap are placed together, in the order of their lines, so that the labels
    of two edges side by side do not change sides. The others come after them.
    """
    placed: dict[int, EdgeLabelBox] = {}
    boxes: list[_Box] = []
    # For every list of nodes: the same nodes, followed by the labels placed so far.
    around: dict[int, tuple[list[_Box], int]] = {}

    def obstacles_of(own: Sequence[_Box]) -> list[_Box]:
        known, seen = around.get(id(own)) or (list(own), 0)
        known.extend(boxes[seen:])
        around[id(own)] = (known, len(boxes))
        return known

    def place(i: int, across: float | None) -> None:
        label = labels[i]
        box = place_edge_label(
            label.polyline,
            label.width,
            label.height,
            obstacles_of(nodes if label.nodes is None else label.nodes),
            vertical=vertical,
            gap=label.gap,
            across=across,
        )
        boxes.append((box.x, box.y, box.width, box.height))
        placed[i] = box

    gaps: dict[tuple[Any, Any], list[int]] = {}
    for i, label in enumerate(labels):
        if label.gap is not None:
            gaps.setdefault((label.gap, label.across), []).append(i)
    for members in gaps.values():
        wishes = []
        for i in members:
            label = labels[i]
            box = place_edge_label(
                label.polyline, label.width, label.height, (), vertical=vertical, gap=label.gap
            )
            wishes.append((box.cx, label.width) if vertical else (box.cy, label.height))
        for i, center in zip(members, _spread(wishes, labels[members[0]].across), strict=True):
            place(i, center)
    for i, label in enumerate(labels):
        if label.gap is None:
            place(i, None)
    return [placed[i] for i in range(len(labels))]


def cover_labels(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    size: tuple[float, float],
    offset: tuple[float, float],
    padding: float,
    *,
    may_shift: bool = True,
) -> tuple[float, float]:
    """Return the canvas size that holds every label with ``padding`` around it.

    A label closer than ``padding`` to the left or top edge moves the whole result, in place.
    """
    boxes = [e["label_position"] for e in edges if "label_position" in e]
    ox, oy = offset
    dx = dy = 0.0
    if may_shift:
        dx = max(0.0, padding - (min(b["x"] for b in boxes) - ox))
        dy = max(0.0, padding - (min(b["y"] for b in boxes) - oy))

    if dx or dy:

        def move(point: tuple[float, float]) -> tuple[float, float]:
            return point[0] + dx, point[1] + dy

        for node in nodes:
            node["x"] += dx
            node["y"] += dy
            for port in node.get("ports", ()):
                port["x"] += dx
                port["y"] += dy
        for edge in edges:
            edge["bends"] = [move(p) for p in edge["bends"]]
            for key in ("source_point", "target_point"):
                if key in edge:
                    edge[key] = move(edge[key])
        for box in boxes:
            box["x"] += dx
            box["y"] += dy
            box["cx"] += dx
            box["cy"] += dy

    right = max(b["x"] + b["width"] for b in boxes) - ox
    bottom = max(b["y"] + b["height"] for b in boxes) - oy
    return max(size[0] + dx, right + padding), max(size[1] + dy, bottom + padding)
