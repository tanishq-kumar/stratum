"""High-level Python layout API for Stratum (py-layerd compatible)."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import LabelPlaces, run_layout_flat
from stratum._nodes import check_unique_ids, node_size
from stratum.labels import add_labels, label_position, label_size, label_text, shifted
from stratum.options import (
    Direction,
    EdgeRouting,
    LayerConstraint,
    Layering,
    LayoutOptions,
    NodePlacement,
)
from stratum.ports import PortPlace, edge_port_ids, edge_port_specs, placed_ports


def _previous_middles(
    previous: Mapping[str, Any] | Sequence[Mapping[str, Any]],
    ids: Sequence[str],
    *,
    vertical: bool,
) -> list[float]:
    """The middle of each node across the flow in a previous layout, or NaN for a new node."""
    old_nodes = previous["nodes"] if isinstance(previous, Mapping) else previous
    axis, size_key = ("x", "width") if vertical else ("y", "height")
    middles: dict[str, float] = {}
    for node in old_nodes:
        # React Flow nodes keep their place in `position` and their size in `measured`.
        at = node.get("position", node).get(axis)
        size = (node.get("measured") or node).get(size_key)
        if at is not None:
            middles[str(node["id"])] = float(at) + float(size or 0.0) * 0.5
    return [middles.get(node_id, math.nan) for node_id in ids]


def layout(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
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
    parallel: bool = False,
    initial_positions: Mapping[str | int, tuple[float, float]] | None = None,
    fixed_ids: frozenset[str | int] | set[str | int] | None = None,
    previous: Mapping[str, Any] | Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Lay out a directed graph using the Blood core and return positioned nodes/edges.

    Pass the result of an earlier call (or its nodes) as ``previous`` to keep the graph steady after
    an edit: nodes that share a layer keep their order. New nodes are placed next to their
    neighbours.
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

    inf = math.inf
    id_to_idx: dict[str | int, int] = {}
    idx_to_str: list[str] = []
    widths: list[float] = []
    heights: list[float] = []
    constrained: dict[int, int] = {}
    any_ports = False
    only_strings = True

    for idx, node in enumerate(nodes):
        raw_id = node["id"]
        id_to_idx[raw_id] = idx
        if isinstance(raw_id, str):
            idx_to_str.append(raw_id)
        else:
            idx_to_str.append(str(raw_id))
            only_strings = False
        width = node.get("width", 100.0)
        height = node.get("height", 40.0)
        # Most sizes are fine as they are.
        widths.append(width if type(width) is float and 0.0 <= width < inf else node_size(width))
        heights.append(
            height if type(height) is float and 0.0 <= height < inf else node_size(height)
        )
        if node.get("ports"):
            any_ports = True
        raw_lc = node.get("layer_constraint")
        if raw_lc is None:
            raw_lc = node.get("layerConstraint")
        if raw_lc is not None:
            lc = LayerConstraint.parse(raw_lc)
            if lc is not LayerConstraint.NONE:
                constrained[idx] = int(lc)

    if not only_strings or len(id_to_idx) != len(idx_to_str):
        check_unique_ids(idx_to_str)

    edge_src: list[int] = []
    edge_tgt: list[int] = []
    edge_ids: list[str] = []
    label_sizes: dict[int, tuple[float, float]] = {}
    for idx, edge in enumerate(edges):
        src_raw = edge["source"]
        tgt_raw = edge["target"]
        src_i = id_to_idx.get(src_raw)
        if src_i is None:
            raise ValueError(f"unknown source node id: {src_raw!r}")
        tgt_i = id_to_idx.get(tgt_raw)
        if tgt_i is None:
            raise ValueError(f"unknown target node id: {tgt_raw!r}")
        edge_src.append(src_i)
        edge_tgt.append(tgt_i)
        raw_eid = edge.get("id")
        edge_ids.append(
            raw_eid
            if isinstance(raw_eid, str)
            else (str(raw_eid) if raw_eid is not None else f"e{idx}")
        )
        if "label" in edge or "label_width" in edge or "labelWidth" in edge:
            raw_lw = edge.get("label_width")
            raw_lh = edge.get("label_height")
            size = label_size(
                edge.get("label"),
                edge.get("labelWidth") if raw_lw is None else raw_lw,
                edge.get("labelHeight") if raw_lh is None else raw_lh,
            )
            if size is not None:
                label_sizes[idx] = size

    pinned: dict[str, tuple[float, float]] = (
        {str(k): (float(v[0]), float(v[1])) for k, v in initial_positions.items()}
        if initial_positions
        else {}
    )
    fixed: frozenset[str] = frozenset(str(x) for x in fixed_ids) if fixed_ids else frozenset()
    has_fixed = bool(fixed and pinned)

    has_any_label = bool(label_sizes)
    label_gaps: list[tuple[float, float]] = []
    label_places: list[LabelPlaces] = []
    none = (math.nan, 0.0)

    port_places: dict[int, dict[str, PortPlace]] = {}

    vertical = effective_opts.direction in (Direction.DOWN, Direction.UP)
    xs, ys, bend_start, bend_len, bend_x, bend_y, total_w, total_h = run_layout_flat(
        widths,
        heights,
        edge_src,
        edge_tgt,
        effective_opts,
        parallel=parallel,
        constraints=([constrained.get(i, 0) for i in range(len(widths))] if constrained else None),
        label_sizes=(
            (
                [label_sizes.get(i, none)[0] for i in range(len(edge_ids))],
                [label_sizes.get(i, none)[1] for i in range(len(edge_ids))],
            )
            if has_any_label
            else None
        ),
        label_gaps=label_gaps,
        ports=(
            edge_port_specs(nodes, edges, edge_src, edge_tgt, widths, heights, places=port_places)
            if any_ports
            else None
        ),
        previous=(
            _previous_middles(previous, idx_to_str, vertical=vertical)
            if previous is not None
            else None
        ),
        # The core does not know about pinned nodes, so their labels are placed after the layout.
        label_places=None if has_fixed else label_places,
        offset=offset,
    )

    if label_places:
        total_w, total_h = label_places[0].size
    for dx, dy in (offset, *(placed.move for placed in label_places)):
        xs, bend_x = shifted(xs, dx), shifted(bend_x, dx)
        ys, bend_y = shifted(ys, dy), shifted(bend_y, dy)
    points = list(zip(bend_x, bend_y, strict=True))

    positioned_nodes: list[dict[str, Any]] = [
        {"id": node_id, "x": x, "y": y, "width": width, "height": height}
        for node_id, x, y, width, height in zip(idx_to_str, xs, ys, widths, heights, strict=True)
    ]
    if has_fixed:
        for node_out in positioned_nodes:
            nid_str = node_out["id"]
            if nid_str in fixed and nid_str in pinned:
                node_out["x"], node_out["y"] = pinned[nid_str]
    for idx, places in port_places.items():
        node_out = positioned_nodes[idx]
        node_out["ports"] = placed_ports(places, nodes[idx]["ports"], node_out["x"], node_out["y"])
    positioned_edges: list[dict[str, Any]] = [
        {
            "id": edge_id,
            "source": idx_to_str[src],
            "target": idx_to_str[tgt],
            "bends": points[start : start + length],
        }
        for edge_id, src, tgt, start, length in zip(
            edge_ids, edge_src, edge_tgt, bend_start, bend_len, strict=True
        )
    ]
    label_rooms: dict[int, tuple[float, float, float, float]] = {}
    for idx, edge_out in enumerate(positioned_edges) if port_places or has_any_label else ():
        raw_edge = edges[idx]
        if port_places:
            # The bends already lead from port to port.
            for key, node_idx, port_id in zip(
                ("source_point", "target_point"),
                (edge_src[idx], edge_tgt[idx]),
                edge_port_ids(raw_edge),
                strict=True,
            ):
                if port_id is None or node_idx not in port_places:
                    continue
                place = port_places[node_idx].get(str(port_id))
                if place is not None:
                    node_out = positioned_nodes[node_idx]
                    edge_out[key] = (node_out["x"] + place[1], node_out["y"] + place[2])

        if idx in label_sizes:
            text = label_text(raw_edge.get("label"))
            if text is not None:
                edge_out["label"] = text
            if label_places:
                edge_out["label_position"] = label_position(label_places[0].boxes, idx)
                continue
            lo, hi = label_gaps[idx]
            # A pinned node was moved after layout, so the gap no longer describes its edges.
            ends = (edge_out["source"], edge_out["target"])
            moved = any(i in fixed and i in pinned for i in ends)
            label_rooms[idx] = (0.0, 0.0, 0.0, 0.0) if moved else (lo, hi, 0.0, 0.0)

    if label_sizes and has_fixed:
        total_w, total_h = add_labels(
            positioned_nodes,
            positioned_edges,
            list(zip(edge_src, edge_tgt, strict=True)),
            label_sizes,
            label_rooms,
            size=(total_w, total_h),
            offset=offset,
            padding=effective_opts.padding,
            vertical=vertical,
            # Pinned nodes have to stay where the caller put them.
            can_move=False,
        )

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": total_w,
        "height": total_h,
        "edge_routing": effective_opts.edge_routing.name,
    }
