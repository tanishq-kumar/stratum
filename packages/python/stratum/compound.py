"""Bottom-up hierarchical compound graph layout powered by Blood stratum_core."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_compound
from stratum._nodes import check_unique_ids
from stratum.labels import label_position, label_size, label_text, shifted
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement
from stratum.ports import (
    PortPlace,
    edge_port_ids,
    edge_port_specs,
    placed_ports,
    port_places,
)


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
    - An edge with a ``label`` gets a ``label_position``, also in absolute coordinates. The
      layout makes room for labels, inside the innermost container that holds both ends.
    - Edges with a ``source_port`` or ``target_port`` start and end at that port. The ``ports`` of
      a node are returned in the same coordinates as its ``x`` and ``y``.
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

    label_sizes = [
        _label_size(e) if "label" in e or "label_width" in e or "labelWidth" in e else None
        for e in edges
    ]
    has_labels = any(label_sizes)

    # An unknown endpoint gets an index out of range: the core skips that edge.
    sources = [index_of.get(str(e["source"]), count) for e in edges]
    targets = [index_of.get(str(e["target"]), count) for e in edges]
    widths = [float(n.get("width", 100.0)) for n in nodes]
    heights = [float(n.get("height", 40.0)) for n in nodes]
    places: dict[int, dict[str, PortPlace]] = {}
    ports = edge_port_specs(
        nodes, edges, sources, targets, widths, heights, frozenset(parents), places
    )
    result = run_layout_compound(
        widths,
        heights,
        parents,
        sources,
        targets,
        effective_opts,
        group_padding=group_padding,
        group_header_height=group_header_height,
        label_sizes=(
            (
                [s[0] if s else math.nan for s in label_sizes],
                [s[1] if s else 0.0 for s in label_sizes],
            )
            if has_labels
            else None
        ),
        ports=ports,
        offset=offset,
    )

    width, height = (
        result.labels.size if result.labels else (result.total_width, result.total_height)
    )
    xs, ys, bend_x, bend_y = result.x, result.y, result.bend_x, result.bend_y
    for dx, dy in (offset, result.labels.move if result.labels else (0.0, 0.0)):
        xs, bend_x = shifted(xs, dx), shifted(bend_x, dx)
        ys, bend_y = shifted(ys, dy), shifted(bend_y, dy)
    all_points = list(zip(bend_x, bend_y, strict=True))
    positioned_nodes: list[dict[str, Any]] = []
    for i, nid in enumerate(all_ids):
        p = parents[i]
        positioned_nodes.append(
            {
                "id": nid,
                "x": xs[i],
                "y": ys[i],
                "width": result.width[i],
                "height": result.height[i],
                "parent_id": all_ids[p] if p >= 0 else None,
            }
        )
        raw_ports = nodes[i].get("ports")
        if raw_ports:
            # Groups get their size from the layout, and a size that is not a number becomes 0.
            if i not in places or (widths[i], heights[i]) != (result.width[i], result.height[i]):
                places[i] = port_places(raw_ports, result.width[i], result.height[i])
            positioned_nodes[i]["ports"] = placed_ports(places[i], raw_ports, xs[i], ys[i])

    orthogonal = effective_opts.edge_routing == EdgeRouting.ORTHOGONAL
    positioned_edges: list[dict[str, Any]] = []
    for idx, e in enumerate(edges):
        start = result.bend_start[idx]
        points = all_points[start : start + result.bend_len[idx]]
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
        if ports:
            for key, end, port_id in zip(
                ("source_point", "target_point"),
                (sources[idx], targets[idx]),
                edge_port_ids(e),
                strict=True,
            ):
                place = places[end].get(str(port_id)) if end in places else None
                if place is not None:
                    edge_out[key] = (xs[end] + place[1], ys[end] + place[2])
        text = label_text(e.get("label"))
        if text is not None:
            edge_out["label"] = text
        if result.labels and label_sizes[idx] and max(sources[idx], targets[idx]) < count:
            edge_out["label_position"] = label_position(result.labels.boxes, idx)
        positioned_edges.append(edge_out)

    if relative_children:
        for i, p in enumerate(parents):
            if p >= 0:
                positioned_nodes[i]["x"] = result.x[i] - result.x[p]
                positioned_nodes[i]["y"] = result.y[i] - result.y[p]
                if i in places:
                    node = positioned_nodes[i]
                    node["ports"] = placed_ports(places[i], nodes[i]["ports"], node["x"], node["y"])

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": width,
        "height": height,
        "edge_routing": effective_opts.edge_routing.name,
    }


def _label_size(edge: Mapping[str, Any]) -> tuple[float, float] | None:
    width = edge.get("label_width")
    height = edge.get("label_height")
    return label_size(
        edge.get("label"),
        edge.get("labelWidth") if width is None else width,
        edge.get("labelHeight") if height is None else height,
    )
