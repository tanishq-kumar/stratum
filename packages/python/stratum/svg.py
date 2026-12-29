"""Zero-dependency SVG renderer for Stratum layout results."""

from __future__ import annotations

import math
import unicodedata
from collections.abc import Mapping, Sequence
from html import escape
from typing import Any

from stratum.labels import label_lines, label_text

_THEMES: dict[str, dict[str, str]] = {
    "blood": {
        "bg": "#080808",
        "node_fill": "#141414",
        "node_stroke": "#dc1f3a",
        "node_text": "#edece7",
        "group_fill": "#dc1f3a",
        "group_stroke": "#dc1f3a",
        "edge": "#dc1f3a",
        "port": "#ff3552",
        "label_bg": "#1a1a1a",
        "label_text": "#edece7",
    },
    "dark": {
        "bg": "#0f172a",
        "node_fill": "#1e293b",
        "node_stroke": "#38bdf8",
        "node_text": "#f8fafc",
        "group_fill": "#38bdf8",
        "group_stroke": "#38bdf8",
        "edge": "#94a3b8",
        "port": "#38bdf8",
        "label_bg": "#0f172a",
        "label_text": "#e2e8f0",
    },
    "light": {
        "bg": "#ffffff",
        "node_fill": "#f8fafc",
        "node_stroke": "#334155",
        "node_text": "#0f172a",
        "group_fill": "#0ea5e9",
        "group_stroke": "#0284c7",
        "edge": "#475569",
        "port": "#0284c7",
        "label_bg": "#ffffff",
        "label_text": "#0f172a",
    },
}


_DEFAULT_THEME = "blood"

# How far before and after a corner the rounded part of a spline begins, in pixels.
_ROUNDING = 12.0

_Point = tuple[float, float]
_Box = tuple[float, float, float, float]


def _palette(theme: str | Mapping[str, str]) -> dict[str, str]:
    """The colors of a theme by name, or of a mapping with its own colors on top of a theme."""
    custom: Mapping[str, str] = {} if isinstance(theme, str) else theme
    base = theme if isinstance(theme, str) else theme.get("base", _DEFAULT_THEME)
    if base not in _THEMES:
        raise ValueError(f"unknown SVG theme: {base!r} (expected one of {sorted(_THEMES)})")
    palette = dict(_THEMES[base])
    for key, color in custom.items():
        if key == "base":
            continue
        if key not in palette:
            expected = ["base", *palette]
            raise ValueError(f"unknown SVG color: {key!r} (expected one of {expected})")
        if not isinstance(color, str):
            raise ValueError(f"SVG color {key!r} must be a string, got {color!r}")
        palette[key] = escape(color)
    return palette


def _box(node: Mapping[str, Any]) -> _Box:
    x, y = float(node["x"]), float(node["y"])
    return x, y, x + float(node["width"]), y + float(node["height"])


def _middle(box: _Box) -> _Point:
    return (box[0] + box[2]) * 0.5, (box[1] + box[3]) * 0.5


def _outside(p: _Point, box: _Box) -> bool:
    return p[0] < box[0] or p[0] > box[2] or p[1] < box[1] or p[1] > box[3]


def _between(a: _Point, b: _Point, t: float) -> _Point:
    return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t


def _leave_line(path: list[_Point], box: _Box, straight: bool) -> list[_Point]:
    """Cut off the start of a path, up to where it first leaves the box.

    ``straight`` leaves the box at a right angle where that is possible.
    """
    i = next((i for i, p in enumerate(path) if _outside(p, box)), 0)
    if i == 0:
        return path
    a, b = path[i - 1], path[i]
    if straight and (box[0] <= b[0] <= box[2] or box[1] <= b[1] <= box[3]):
        a = min(max(b[0], box[0]), box[2]), min(max(b[1], box[1]), box[3])
        return [a, *path[i:]]
    step = 1.0
    for axis in (0, 1):
        border = box[axis] if b[axis] < a[axis] else box[axis + 2]
        if b[axis] < box[axis] or b[axis] > box[axis + 2]:
            step = min(step, (border - a[axis]) / (b[axis] - a[axis]))
    return [_between(a, b, step), *path[i:]]


def _split_curve(curve: list[_Point], t: float) -> tuple[list[_Point], _Point]:
    """The part of a cubic Bezier curve from ``t`` to its end, and the point at ``t``."""
    a, b, c, d = curve
    ab, bc, cd = _between(a, b, t), _between(b, c, t), _between(c, d, t)
    abc, bcd = _between(ab, bc, t), _between(bc, cd, t)
    at = _between(abc, bcd, t)
    return [at, bcd, cd, d], at


def _leave_curve(curve: list[_Point], box: _Box) -> list[_Point]:
    """Cut off the start of a cubic Bezier curve, up to where it first leaves the box."""
    if _outside(curve[0], box):
        return curve
    steps = 32
    for i in range(1, steps + 1):
        if _outside(_split_curve(curve, i / steps)[1], box):
            break
    else:
        return curve
    inside, outside = (i - 1) / steps, i / steps
    for _ in range(20):
        t = (inside + outside) * 0.5
        if _outside(_split_curve(curve, t)[1], box):
            outside = t
        else:
            inside = t
    return _split_curve(curve, outside)[0]


def _xy(p: _Point) -> str:
    return f"{p[0]:.1f},{p[1]:.1f}"


def _toward(corner: _Point, p: _Point) -> _Point:
    """Where the rounding of a corner starts, on the line to its neighbor."""
    length = math.dist(corner, p)
    return _between(corner, p, min(_ROUNDING / length, 0.5))


def _edge_path(
    edge: Mapping[str, Any], source: Mapping[str, Any], target: Mapping[str, Any], routing: str
) -> str:
    """The SVG path of an edge, from border to border.

    Edges with a ``source_point`` and ``target_point`` already end on the borders. The others lead
    from center to center, and nodes are drawn on top of them, so both ends are cut off.
    """
    splines = routing == "SPLINES"
    start, stop = edge.get("source_point"), edge.get("target_point")
    source_box, target_box = _box(source), _box(target)
    bends: Sequence[_Point] = edge.get("bends", ())
    loop = edge["source"] == edge["target"]
    ends = (start or _middle(source_box), *bends, stop or _middle(target_box))
    path = [(float(x), float(y)) for x, y in ends]
    if splines and not loop and len(bends) == 2:
        path = path if start else _leave_curve(path, source_box)
        path = path if stop else _leave_curve(path[::-1], target_box)[::-1]
        first, *rest = [_xy(p) for p in path]
        return f"M {first} C {' '.join(rest)}"

    straight = loop or routing == "ORTHOGONAL"
    path = path if start else _leave_line(path, source_box, straight)
    path = path if stop else _leave_line(path[::-1], target_box, straight)[::-1]
    # Two equal points in a row would leave the arrowhead without a direction.
    kept = [p for i, p in enumerate(path) if i == 0 or _xy(p) != _xy(path[i - 1])]
    path = kept if len(kept) > 1 else path
    if not splines or loop:
        return "M " + " L ".join(_xy(p) for p in path)
    parts = [f"M {_xy(path[0])}"]
    for before, corner, after in zip(path, path[1:], path[2:], strict=False):
        a, b = _toward(corner, before), _toward(corner, after)
        parts.append(f"L {_xy(a)} Q {_xy(corner)} {_xy(b)}")
    return " ".join([*parts, f"L {_xy(path[-1])}"])


def _label_text_elements(
    text: str, x: float, y: float, width: float, height: float, fill: str
) -> str:
    """Draw label text one line under the other, in a font small enough to stay in its box."""
    lines = label_lines(text)
    line_height = min(14.0, height / len(lines)) if len(lines) > 1 else 14.0
    font_size = min(11.0, line_height * 11.0 / 14.0)
    # Monospace advance widths: 0.6 em, and 1 em for East Asian wide characters and emoji.
    ems = max(
        sum(1.0 if unicodedata.east_asian_width(c) in "WF" else 0.6 for c in line) for line in lines
    )
    if ems * font_size > width:
        font_size = max(width - 4.0, 0.0) / ems
    cx = x + width * 0.5
    attrs = (
        f'text-anchor="middle" fill="{fill}" font-family="monospace" font-size="{font_size:.3g}"'
    )
    if len(lines) == 1:
        baseline = y + height * 0.5 + 4.0
        return f'  <text x="{cx:.1f}" y="{baseline:.1f}" {attrs}>{escape(text)}</text>'
    first = y + height * 0.5 - line_height * (len(lines) - 1) * 0.5 + font_size * 4.0 / 11.0
    spans = "".join(
        f'<tspan x="{cx:.1f}" y="{first + i * line_height:.1f}">{escape(line)}</tspan>'
        for i, line in enumerate(lines)
    )
    return f"  <text {attrs}>{spans}</text>"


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
    palette = _palette(theme)
    routing = str(result.get("edge_routing", "ORTHOGONAL"))

    nodes = result.get("nodes", ())
    edges = result.get("edges", ())
    width = float(result.get("width", 0.0)) + padding * 2.0
    height = float(result.get("height", 0.0)) + padding * 2.0
    width = max(width, 64.0)
    height = max(height, 64.0)

    node_by_id: dict[str, Mapping[str, Any]] = {str(n["id"]): n for n in nodes}

    # A layout with an offset or pinned nodes can put labels outside its width and height.
    shift_x = shift_y = padding
    boxes = [e["label_position"] for e in edges if e.get("label_position") is not None]
    if boxes:
        left = min(0.0, min(float(b["x"]) for b in boxes))
        top = min(0.0, min(float(b["y"]) for b in boxes))
        right = max(float(b["x"]) + float(b["width"]) for b in boxes)
        bottom = max(float(b["y"]) + float(b["height"]) for b in boxes)
        width = max(width, right + padding * 2.0) - left
        height = max(height, bottom + padding * 2.0) - top
        shift_x -= left
        shift_y -= top
    lines: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.1f}" height="{height:.1f}" '
        f'viewBox="0 0 {width:.1f} {height:.1f}">',
        "<defs>",
        '  <marker id="stratum-arrow" viewBox="0 0 10 10" refX="9" refY="5" '
        'markerWidth="7" markerHeight="7" orient="auto-start-reverse">',
        f'    <path d="M 0 1 L 10 5 L 0 9 z" fill="{palette["edge"]}"/>',
        "  </marker>",
        "</defs>",
        f'<rect width="{width:.1f}" height="{height:.1f}" fill="{palette["bg"]}"/>',
        f'<g transform="translate({shift_x:.1f},{shift_y:.1f})">',
    ]

    # 1. Compound group containers behind regular nodes
    for node in nodes:
        if not node.get("is_group"):
            continue
        x = float(node["x"])
        y = float(node["y"])
        w = float(node["width"])
        h = float(node["height"])
        label = escape(str(node.get("label", node["id"])))
        lines.append(
            f'  <rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="8" '
            f'fill="{palette["group_fill"]}" fill-opacity="0.06" '
            f'stroke="{palette["group_stroke"]}" stroke-width="1.5" stroke-dasharray="6 4"/>'
        )
        lines.append(
            f'  <text x="{x + 10.0:.1f}" y="{y + 18.0:.1f}" fill="{palette["group_stroke"]}" '
            f'font-family="monospace" font-size="12" font-weight="700">{label}</text>'
        )

    # 2. Edges with bends & arrowheads
    for edge in edges:
        src = node_by_id.get(str(edge["source"]))
        tgt = node_by_id.get(str(edge["target"]))
        if src is None or tgt is None:
            continue
        d = _edge_path(edge, src, tgt, routing)
        lines.append(
            f'  <path d="{d}" fill="none" stroke="{palette["edge"]}" stroke-width="2" '
            f'marker-end="url(#stratum-arrow)"/>'
        )

    # 3. Regular nodes + ports
    for node in nodes:
        if node.get("is_group"):
            continue
        x = float(node["x"])
        y = float(node["y"])
        w = float(node["width"])
        h = float(node["height"])
        label = escape(str(node.get("label", node["id"])))
        lines.append(
            f'  <rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="6" '
            f'fill="{palette["node_fill"]}" stroke="{palette["node_stroke"]}" stroke-width="1.8"/>'
        )
        lines.append(
            f'  <text x="{x + w * 0.5:.1f}" y="{y + h * 0.5 + 4.0:.1f}" text-anchor="middle" '
            f'fill="{palette["node_text"]}" font-family="monospace" font-size="13" '
            f'font-weight="600">{label}</text>'
        )
        for port in node.get("ports", ()):
            px = float(port["x"])
            py = float(port["y"])
            lines.append(
                f'  <circle cx="{px:.1f}" cy="{py:.1f}" r="3.5" fill="{palette["port"]}"/>'
            )

    # 4. Edge labels
    for edge in edges:
        lp = edge.get("label_position")
        if lp is None:
            continue
        lx = float(lp["x"])
        ly = float(lp["y"])
        lw = float(lp["width"])
        lh = float(lp["height"])
        text = label_text(edge.get("label")) or ""
        lines.append(
            f'  <rect x="{lx:.1f}" y="{ly:.1f}" width="{lw:.1f}" height="{lh:.1f}" rx="4" '
            f'fill="{palette["label_bg"]}" stroke="{palette["edge"]}" stroke-width="1"/>'
        )
        lines.append(_label_text_elements(text, lx, ly, lw, lh, palette["label_text"]))

    lines.append("</g>")
    lines.append("</svg>")
    return "\n".join(lines) + "\n"
