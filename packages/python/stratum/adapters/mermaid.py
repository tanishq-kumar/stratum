"""Mermaid flowchart exporter for Stratum graphs and layout results."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

from stratum.options import Direction

_SAFE_ID = re.compile(r"[^A-Za-z0-9_]")


def _mermaid_id(raw: str) -> str:
    cleaned = _SAFE_ID.sub("_", raw)
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"n_{cleaned}"
    return cleaned


def _mermaid_dir(direction: str | Direction) -> str:
    d = Direction.parse(direction)
    return {
        Direction.RIGHT: "LR",
        Direction.LEFT: "RL",
        Direction.DOWN: "TD",
        Direction.UP: "BT",
    }[d]


def _sanitize_label(raw: Any) -> str:
    return str(raw).replace("\r", " ").replace("\n", " ")


def to_mermaid(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    direction: str | Direction = Direction.RIGHT,
) -> str:
    """Export nodes and edges to a Mermaid `flowchart` diagram string."""
    lines: list[str] = [f"flowchart {_mermaid_dir(direction)}"]
    id_map: dict[str, str] = {}

    for node in nodes:
        raw_id = str(node["id"])
        mid = _mermaid_id(raw_id)
        id_map[raw_id] = mid
        label = _sanitize_label(node.get("label", raw_id)).replace('"', '\\"')
        lines.append(f'    {mid}["{label}"]')

    for edge in edges:
        src = id_map.get(str(edge["source"]), _mermaid_id(str(edge["source"])))
        tgt = id_map.get(str(edge["target"]), _mermaid_id(str(edge["target"])))
        lbl = edge.get("label")
        if lbl is not None and str(lbl):
            safe_lbl = _sanitize_label(lbl).replace("|", "/")
            lines.append(f"    {src} -->|{safe_lbl}| {tgt}")
        else:
            lines.append(f"    {src} --> {tgt}")

    return "\n".join(lines) + "\n"
