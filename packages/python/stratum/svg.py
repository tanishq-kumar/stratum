"""Zero-dependency SVG renderer for Stratum layout results."""

from __future__ import annotations

from collections.abc import Mapping
from html import escape
from typing import Any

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


def to_svg(
    result: Mapping[str, Any],
    *,
    theme: str = "blood",
    padding: float = 16.0,
) -> str:
    """Render a Stratum layout result dictionary into a standalone SVG string."""
    palette = _THEMES.get(theme)
    if palette is None:
        raise ValueError(f"unknown SVG theme: {theme!r} (expected one of {sorted(_THEMES)})")

    nodes = result.get("nodes", ())
    edges = result.get("edges", ())
    width = float(result.get("width", 0.0)) + padding * 2.0
    height = float(result.get("height", 0.0)) + padding * 2.0
    width = max(width, 64.0)
    height = max(height, 64.0)

    node_by_id: dict[str, Mapping[str, Any]] = {str(n["id"]): n for n in nodes}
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
        f'<g transform="translate({padding:.1f},{padding:.1f})">',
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
        sp = edge.get("source_point") or (
            float(src["x"]) + float(src["width"]) * 0.5,
            float(src["y"]) + float(src["height"]) * 0.5,
        )
        tp = edge.get("target_point") or (
            float(tgt["x"]) + float(tgt["width"]) * 0.5,
            float(tgt["y"]) + float(tgt["height"]) * 0.5,
        )
        pts = [sp, *edge.get("bends", ()), tp]
        d = "M " + " L ".join(f"{float(px):.1f},{float(py):.1f}" for px, py in pts)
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
        text = escape(str(edge.get("label", "")))
        lines.append(
            f'  <rect x="{lx:.1f}" y="{ly:.1f}" width="{lw:.1f}" height="{lh:.1f}" rx="4" '
            f'fill="{palette["label_bg"]}" stroke="{palette["edge"]}" stroke-width="1"/>'
        )
        lines.append(
            f'  <text x="{lx + lw * 0.5:.1f}" y="{ly + lh * 0.5 + 4.0:.1f}" text-anchor="middle" '
            f'fill="{palette["label_text"]}" font-family="monospace" font-size="11">{text}</text>'
        )

    lines.append("</g>")
    lines.append("</svg>")
    return "\n".join(lines) + "\n"
