"""Bottom-up hierarchical compound graph layout powered by Blood stratum_core."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_compound
from stratum._nodes import check_unique_ids
from stratum.labels import EdgeLabel, cover_labels, label_size, label_text, place_edge_labels
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement
from stratum.ports import edge_port_ids, edge_port_specs, resolve_node_ports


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

    label_sizes = [_label_size(e) for e in edges]
    has_labels = any(label_sizes)

    # An unknown endpoint gets an index out of range: the core skips that edge.
    sources = [index_of.get(str(e["source"]), count) for e in edges]
    targets = [index_of.get(str(e["target"]), count) for e in edges]
    ends = list(zip(sources, targets, strict=True))
    widths = [float(n.get("width", 100.0)) for n in nodes]
    heights = [float(n.get("height", 40.0)) for n in nodes]
    ports = edge_port_specs(
        nodes, edges, ends, list(zip(widths, heights, strict=True)), frozenset(parents)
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
            ([s[0] if s else 0.0 for s in label_sizes], [s[1] if s else 0.0 for s in label_sizes])
            if has_labels
            else None
        ),
        ports=ports,
    )

    ox, oy = offset
    positioned_nodes: list[dict[str, Any]] = []
    for i, nid in enumerate(all_ids):
        p = parents[i]
        positioned_nodes.append(
            {
                "id": nid,
                "x": result.x[i] + ox,
                "y": result.y[i] + oy,
                "width": result.width[i],
                "height": result.height[i],
                "parent_id": all_ids[p] if p >= 0 else None,
            }
        )
        if nodes[i].get("ports"):
            positioned_nodes[i]["ports"] = _placed_ports(positioned_nodes[i], nodes[i]["ports"])

    port_points: dict[tuple[int, str], tuple[float, float]] = {}
    if ports:
        for i, node in enumerate(positioned_nodes):
            for port in node.get("ports", ()):
                port_points[i, port["id"]] = (port["x"], port["y"])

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
        if ports:
            for key, end, port_id in zip(
                ("source_point", "target_point"), ends[idx], edge_port_ids(e), strict=True
            ):
                point = port_points.get((end, str(port_id)))
                if point is not None:
                    edge_out[key] = point
        text = label_text(e.get("label"))
        if text is not None:
            edge_out["label"] = text
        positioned_edges.append(edge_out)

    width, height = result.total_width, result.total_height
    labeled = [
        i for i, s in enumerate(label_sizes) if s and sources[i] < count and targets[i] < count
    ]
    if labeled:
        vertical = effective_opts.direction in (Direction.DOWN, Direction.UP)
        labels = _nested_labels(
            labeled,
            positioned_nodes,
            positioned_edges,
            label_sizes,
            result.label_room,
            parents,
            ends,
            vertical,
            (ox, oy),
        )
        for i, placed in zip(
            labeled, place_edge_labels(labels, (), vertical=vertical), strict=True
        ):
            positioned_edges[i]["label_position"] = placed.as_dict()
        usable = effective_opts.padding
        if not (math.isfinite(usable) and usable >= 0.0):
            usable = 12.0
        width, height = cover_labels(
            positioned_nodes, positioned_edges, (width, height), offset, usable
        )

    if relative_children:
        for i, p in enumerate(parents):
            if p >= 0:
                positioned_nodes[i]["x"] = result.x[i] - result.x[p]
                positioned_nodes[i]["y"] = result.y[i] - result.y[p]
                if "ports" in positioned_nodes[i]:
                    positioned_nodes[i]["ports"] = _placed_ports(
                        positioned_nodes[i], nodes[i]["ports"]
                    )

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": width,
        "height": height,
        "edge_routing": effective_opts.edge_routing.name,
    }


def _placed_ports(node: Mapping[str, Any], raw_ports: Sequence[Any]) -> list[dict[str, Any]]:
    placed = resolve_node_ports(node["x"], node["y"], node["width"], node["height"], raw_ports)
    return [{"id": p.id, "side": p.side.value, "x": p.x, "y": p.y} for p in placed]


def _label_size(edge: Mapping[str, Any]) -> tuple[float, float] | None:
    width = edge.get("label_width")
    height = edge.get("label_height")
    return label_size(
        edge.get("label"),
        edge.get("labelWidth") if width is None else width,
        edge.get("labelHeight") if height is None else height,
    )


def _nested_labels(
    labeled: Sequence[int],
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    sizes: Sequence[tuple[float, float] | None],
    room: Sequence[float],
    parents: Sequence[int],
    ends: Sequence[tuple[int, int]],
    vertical: bool,
    offset: tuple[float, float],
) -> list[EdgeLabel]:
    """Return the labels of a graph with containers, for ``place_edge_labels``.

    Nothing else is in the gap of a label. A label without one stays clear of every box, except
    the containers around its whole edge.
    """
    flow, across = (offset[1], offset[0]) if vertical else offset
    boxes = [(n["x"], n["y"], n["width"], n["height"]) for n in nodes]
    around: dict[frozenset[int], list[tuple[float, float, float, float]]] = {}

    def containers_of(i: int) -> set[int]:
        out: set[int] = set()
        p = parents[i]
        # Parents that form a cycle end the walk.
        while p >= 0 and p not in out:
            out.add(p)
            p = parents[p]
        return out

    def obstacles(u: int, v: int) -> list[tuple[float, float, float, float]]:
        shared = (containers_of(u) | {u}) & (containers_of(v) | {v})
        if u == v:
            shared.discard(u)
        key = frozenset(shared)
        if key not in around:
            around[key] = [box for i, box in enumerate(boxes) if i not in shared]
        return around[key]

    def center(i: int) -> tuple[float, float]:
        x, y, w, h = boxes[i]
        return x + w * 0.5, y + h * 0.5

    labels: list[EdgeLabel] = []
    for i in labeled:
        size = sizes[i]
        assert size is not None
        u, v = ends[i]
        edge = edges[i]
        line = [
            edge.get("source_point") or center(u),
            *edge["bends"],
            edge.get("target_point") or center(v),
        ]
        lo, hi, start, end = room[4 * i : 4 * i + 4]
        if hi > lo:
            inside = (start + across, end + across) if end > start else None
            labels.append(EdgeLabel(line, *size, (lo + flow, hi + flow), inside, ()))
        else:
            labels.append(EdgeLabel(line, *size, None, None, obstacles(u, v)))
    return labels
