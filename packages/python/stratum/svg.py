"""SVG export of layout results. The Blood core draws them, with the colors of its themes."""

from __future__ import annotations

import unicodedata
from collections.abc import Mapping
from typing import Any

from stratum._native import run_to_svg
from stratum.labels import label_lines, label_text

# In the order of the core.
_THEMES = ("blood", "dark", "light")
_COLORS = (
    "bg",
    "node_fill",
    "node_stroke",
    "node_text",
    "group_fill",
    "group_stroke",
    "edge",
    "port",
    "label_bg",
    "label_text",
)

_DEFAULT_THEME = "blood"

# The routing codes of the core. Anything else is drawn as polylines.
_ROUTINGS = {"ORTHOGONAL": 0, "SPLINES": 2}

_UNKNOWN_NODE = 2**32 - 1


def _theme_and_colors(theme: str | Mapping[str, str]) -> tuple[int, list[str]]:
    """The number of a theme and your own colors. Empty colors are those of the theme."""
    custom: Mapping[str, str] = {} if isinstance(theme, str) else theme
    base = theme if isinstance(theme, str) else theme.get("base", _DEFAULT_THEME)
    if base not in _THEMES:
        raise ValueError(f"unknown SVG theme: {base!r} (expected one of {sorted(_THEMES)})")
    for key, color in custom.items():
        if key == "base":
            continue
        if key not in _COLORS:
            expected = ["base", *_COLORS]
            raise ValueError(f"unknown SVG color: {key!r} (expected one of {expected})")
        if not isinstance(color, str):
            raise ValueError(f"SVG color {key!r} must be a string, got {color!r}")
    return _THEMES.index(base), [custom.get(key, "") for key in _COLORS]


def _ems(text: str) -> float:
    """The longest line in font sizes: 0.6 per character, and 1 for wide ones and emoji."""
    return max(
        sum(1.0 if unicodedata.east_asian_width(c) in "WF" else 0.6 for c in line)
        for line in label_lines(text)
    )


def to_svg(
    result: Mapping[str, Any],
    *,
    theme: str | Mapping[str, str] = _DEFAULT_THEME,
    padding: float = 16.0,
) -> str:
    """Render a Stratum layout result dictionary into a standalone SVG string.

    ``theme`` is ``"blood"``, ``"dark"`` or ``"light"``, or a mapping with your own colors, such as
    ``{"base": "light", "edge": "#7c3aed"}``. The colors are ``bg``, ``node_fill``,
    ``node_stroke``, ``node_text``, ``group_fill``, ``group_stroke``, ``edge``, ``port``,
    ``label_bg`` and ``label_text``. Those you leave out come from ``base``, or from ``"blood"``.
    """
    theme_number, colors = _theme_and_colors(theme)
    nodes = result.get("nodes", ())
    edges = result.get("edges", ())

    index_of = {str(n["id"]): i for i, n in enumerate(nodes)}
    boxes: list[float] = []
    names: list[str] = []
    ports: list[float] = []
    for i, node in enumerate(nodes):
        boxes += (node["x"], node["y"], node["width"], node["height"])
        names.append(str(node.get("label", node["id"])))
        for port in node.get("ports", ()):
            ports += (i, port["x"], port["y"])

    lines: list[int] = []
    points: list[float] = []
    labels: list[float] = []
    label_texts: list[str] = []
    for edge in edges:
        start, stop = edge.get("source_point"), edge.get("target_point")
        for point in (start, *edge.get("bends", ()), stop):
            if point:
                points += point
        lines += (
            index_of.get(str(edge["source"]), _UNKNOWN_NODE),
            index_of.get(str(edge["target"]), _UNKNOWN_NODE),
            len(points) // 2,
            (1 if start else 0) + (2 if stop else 0),
        )
        box = edge.get("label_position")
        if box is not None:
            text = label_text(edge.get("label")) or ""
            labels += (box["x"], box["y"], box["width"], box["height"], _ems(text))
            label_texts.append(text)

    return run_to_svg(
        size=(float(result.get("width", 0.0)), float(result.get("height", 0.0))),
        edge_routing=_ROUTINGS.get(str(result.get("edge_routing", "ORTHOGONAL")), 1),
        nodes=boxes,
        groups=[1 if n.get("is_group") else 0 for n in nodes],
        ports=ports,
        lines=lines,
        points=points,
        labels=labels,
        texts=[*names, *label_texts, *colors],
        theme=theme_number,
        padding=padding,
    )
