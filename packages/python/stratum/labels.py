"""Edge labels: their text and size, and their places from the Blood core."""

from __future__ import annotations

import math
import numbers
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from stratum._native import run_place_labels

# Estimated size of label text in a box: per character, per line, and around them.
_CHAR_WIDTH = 7.2
_LINE_HEIGHT = 14.0
_LINE_BREAK = re.compile(r"\r\n|\r|\n")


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
    if label is None or isinstance(label, str):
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


def shifted(values: list[float], by: float) -> list[float]:
    """The coordinates after the drawing moved by ``by``."""
    return [v + by for v in values] if by else values


def label_position(boxes: Sequence[float], edge: int) -> dict[str, float]:
    """The place of a label from the six values per edge of the core."""
    x, y, width, height, cx, cy = boxes[6 * edge : 6 * edge + 6]
    return {"x": x, "y": y, "width": width, "height": height, "cx": cx, "cy": cy}


def add_labels(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    ends: Sequence[tuple[int, int]],
    sizes: Mapping[int, tuple[float, float]],
    rooms: Mapping[int, Sequence[float]],
    *,
    size: tuple[float, float],
    offset: tuple[float, float],
    padding: float,
    vertical: bool,
    parents: Sequence[int] = (),
    can_move: bool = True,
) -> tuple[float, float]:
    """Place the labels of a finished layout and write them to its edges, in place.

    ``ends`` has the two nodes of every edge. ``sizes`` and ``rooms`` are by edge: the label size
    and the four values of its room, from the layout. ``parents`` is empty without containers.

    A label closer than ``padding`` to the left or top edge moves the whole result, if
    ``can_move``. Returns the canvas size that holds every label with ``padding`` around it.
    """
    lines: list[int] = []
    labels: list[float] = []
    points: list[float] = []
    for i, label_box in sizes.items():
        edge = edges[i]
        points += edge.get("source_point") or _center(nodes[ends[i][0]])
        for bend in edge["bends"]:
            points += bend
        points += edge.get("target_point") or _center(nodes[ends[i][1]])
        labels += (*label_box, *rooms[i])
        lines += (*ends[i], len(points) // 2)

    boxes = [n[key] for n in nodes for key in ("x", "y", "width", "height")]
    placed, (dx, dy, width, height) = run_place_labels(
        boxes,
        parents,
        lines,
        labels,
        points,
        vertical=vertical,
        offset=offset,
        size=size,
        padding=padding,
        can_move=can_move,
    )
    for k, i in enumerate(sizes):
        edges[i]["label_position"] = EdgeLabelBox(*placed[6 * k : 6 * k + 6]).as_dict()

    if dx or dy:

        def move(point: tuple[float, float]) -> tuple[float, float]:
            return point[0] + dx, point[1] + dy

        for node in nodes:
            for box in (node, *node.get("ports", ())):
                box["x"] += dx
                box["y"] += dy
        for edge in edges:
            edge["bends"] = [move(p) for p in edge["bends"]]
            for key in ("source_point", "target_point"):
                if key in edge:
                    edge[key] = move(edge[key])
    return width, height


def _center(node: Mapping[str, Any]) -> tuple[float, float]:
    return node["x"] + node["width"] * 0.5, node["y"] + node["height"] * 0.5
