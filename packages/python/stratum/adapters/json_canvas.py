"""JSON Canvas 1.0 adapter for Stratum."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def json_canvas(
    canvas: Mapping[str, Any],
    *,
    offset: tuple[float, float] = (0.0, 0.0),
    direction: str | Direction = Direction.RIGHT,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 20.0,
    padding: float = 12.0,
    thoroughness: int = 7,
    random_seed: int = 1,
    options: LayoutOptions | None = None,
    initial_positions: Mapping[str | int, tuple[float, float]] | None = None,
    fixed_ids: frozenset[str | int] | set[str | int] | None = None,
    preserve_positions: bool = False,
) -> dict[str, Any]:
    """Lay out a JSON Canvas 1.0 document ``{"nodes": [...], "edges": [...]}``.

    - Preserves ``type == "group"`` container nodes (applying ``offset`` unless
      ``preserve_positions=True`` and coordinates are already present).
    - Excludes edges attached to group nodes from flat layout while keeping them in output.
    - Rounds computed ``x``/``y`` and bend coordinates to integer canvas pixels.
    - Preserves all unknown top-level, node, and edge fields.
    """
    nodes_in: list[Mapping[str, Any]] = list(canvas.get("nodes") or [])
    edges_in: list[Mapping[str, Any]] = list(canvas.get("edges") or [])

    out_canvas: dict[str, Any] = {k: v for k, v in canvas.items() if k not in ("nodes", "edges")}

    if not nodes_in:
        out_canvas["nodes"] = []
        out_canvas["edges"] = [dict(e) for e in edges_in]
        return out_canvas

    group_ids = {str(n["id"]) for n in nodes_in if n.get("type") == "group"}
    layout_nodes = [n for n in nodes_in if str(n["id"]) not in group_ids]
    layout_edges = [
        e
        for e in edges_in
        if str(e["fromNode"]) not in group_ids and str(e["toNode"]) not in group_ids
    ]

    if not layout_nodes:
        out_canvas["nodes"] = [dict(n) for n in nodes_in]
        out_canvas["edges"] = [dict(e) for e in edges_in]
        return out_canvas

    generic_nodes = [
        {
            "id": str(n["id"]),
            "width": float(n.get("width", 250.0)),
            "height": float(n.get("height", 60.0)),
        }
        for n in layout_nodes
    ]
    generic_edges = [
        {
            "id": str(e.get("id", f"e{idx}")),
            "source": str(e["fromNode"]),
            "target": str(e["toNode"]),
        }
        for idx, e in enumerate(layout_edges)
    ]

    result = layout(
        generic_nodes,
        generic_edges,
        offset=offset,
        direction=direction,
        layering=layering,
        node_placement=node_placement,
        edge_routing=edge_routing,
        spacing_node_node=spacing_node_node,
        spacing_node_between_layers=spacing_node_between_layers,
        padding=padding,
        thoroughness=thoroughness,
        random_seed=random_seed,
        options=options,
        initial_positions=initial_positions,
        fixed_ids=fixed_ids,
    )

    pos_by_id: dict[str, tuple[float, float]] = {n["id"]: (n["x"], n["y"]) for n in result["nodes"]}
    bends_by_id: dict[str, list[tuple[float, float]]] = {
        e["id"]: e["bends"] for e in result["edges"]
    }

    ox, oy = offset
    out_nodes: list[dict[str, Any]] = []
    for n in nodes_in:
        nid = str(n["id"])
        out = dict(n)
        if nid in group_ids:
            if not preserve_positions or out.get("x") is None or out.get("y") is None:
                out["x"] = round(float(out.get("x", 0.0)) + ox)
                out["y"] = round(float(out.get("y", 0.0)) + oy)
            out_nodes.append(out)
            continue

        x, y = pos_by_id[nid]
        if not preserve_positions or out.get("x") is None or out.get("y") is None:
            out["x"] = round(x)
            out["y"] = round(y)
        out_nodes.append(out)

    out_edges: list[dict[str, Any]] = []
    for idx, e in enumerate(edges_in):
        eid = str(e.get("id", f"e{idx}"))
        out = dict(e)
        bends = bends_by_id.get(eid, [])
        if bends:
            out["bends"] = [{"x": round(bx), "y": round(by)} for bx, by in bends]
        out_edges.append(out)

    out_canvas["nodes"] = out_nodes
    out_canvas["edges"] = out_edges
    return out_canvas
