"""Bottom-up hierarchical compound graph layout powered by Blood stratum_core."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_compound
from stratum._nodes import check_unique_ids
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def layout_compound(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    parent_key: str = "parent_id",
    group_padding: float = 24.0,
    group_header_height: float = 28.0,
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
    relative_children: bool = False,
) -> dict[str, Any]:
    """Lay out a hierarchical compound graph bottom-up using Blood stratum_core.

    - Each container node's children are laid out first, and the container is
      auto-sized to enclose its children with ``group_padding`` and
      ``group_header_height``.
    - Cross-hierarchy edges are lifted to the lowest common ancestor level so
      connected groups are ordered and placed cleanly together.
    - With orthogonal routing every edge gets a route that crosses container borders
      but never passes through an unrelated node or container. ``source_point`` and
      ``target_point`` are on the borders of its two nodes and ``bends`` are the turns
      between them, all in absolute canvas coordinates.
    - When ``relative_children=True`` (React Flow convention), child ``x``/``y``
      are returned relative to their direct parent; otherwise absolute canvas
      coordinates are returned (JSON Canvas convention).
    """
    if not nodes:
        return {"nodes": [], "edges": [], "width": 0.0, "height": 0.0}

    effective_opts = options or LayoutOptions(
        direction=Direction.parse(direction),
        layering=Layering.parse(layering),
        node_placement=NodePlacement.parse(node_placement),
        crossing_sweeps=thoroughness,
        spacing_node_node=spacing_node_node,
        spacing_between_layers=spacing_node_between_layers,
        padding=padding,
        edge_routing=EdgeRouting.parse(edge_routing),
        random_seed=random_seed,
    )

    all_ids: list[str] = [str(n["id"]) for n in nodes]
    check_unique_ids(all_ids)
    index_of = {nid: i for i, nid in enumerate(all_ids)}
    count = len(all_ids)

    parents: list[int] = []
    for i, n in enumerate(nodes):
        raw_p = n.get(parent_key)
        p = index_of.get(str(raw_p), -1) if raw_p is not None else -1
        parents.append(p if p != i else -1)

    # An unknown endpoint gets an index out of range: the core skips that edge.
    result = run_layout_compound(
        [float(n.get("width", 100.0)) for n in nodes],
        [float(n.get("height", 40.0)) for n in nodes],
        parents,
        [index_of.get(str(e["source"]), count) for e in edges],
        [index_of.get(str(e["target"]), count) for e in edges],
        effective_opts,
        group_padding=group_padding,
        group_header_height=group_header_height,
    )

    ox, oy = offset
    positioned_nodes: list[dict[str, Any]] = []
    for i, nid in enumerate(all_ids):
        p = parents[i]
        if relative_children and p >= 0:
            nx, ny = result.x[i] - result.x[p], result.y[i] - result.y[p]
        else:
            nx, ny = result.x[i] + ox, result.y[i] + oy
        positioned_nodes.append(
            {
                "id": nid,
                "x": nx,
                "y": ny,
                "width": result.width[i],
                "height": result.height[i],
                "parent_id": all_ids[p] if p >= 0 else None,
            }
        )

    orthogonal = effective_opts.edge_routing == EdgeRouting.ORTHOGONAL
    positioned_edges: list[dict[str, Any]] = []
    for idx, e in enumerate(edges):
        start = result.bend_start[idx]
        points = [
            (result.bend_x[j] + ox, result.bend_y[j] + oy)
            for j in range(start, start + result.bend_len[idx])
        ]
        edge_out: dict[str, Any] = {
            "id": str(e.get("id", f"e{idx}")),
            "source": str(e["source"]),
            "target": str(e["target"]),
            "bends": points,
        }
        if orthogonal and points:
            edge_out["bends"] = points[1:-1]
            edge_out["source_point"] = points[0]
            edge_out["target_point"] = points[-1]
        positioned_edges.append(edge_out)

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": result.total_width,
        "height": result.total_height,
    }
