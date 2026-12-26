"""High-level Python layout API for Stratum (py-layerd compatible)."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_flat
from stratum.labels import EdgeLabelBox, label_size, label_text, place_edge_label
from stratum.options import (
    Direction,
    EdgeRouting,
    LayerConstraint,
    Layering,
    LayoutOptions,
    NodePlacement,
)
from stratum.ports import (
    PositionedPort,
    attach_port_anchors,
    edge_port_ids,
    edge_port_specs,
    resolve_node_ports,
)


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

    id_to_idx: dict[str | int, int] = {}
    idx_to_str: list[str] = []
    widths: list[float] = []
    heights: list[float] = []
    constraints: list[int] = []
    has_constraints = False

    for idx, node in enumerate(nodes):
        raw_id = node["id"]
        id_to_idx[raw_id] = idx
        idx_to_str.append(raw_id if isinstance(raw_id, str) else str(raw_id))
        w_val = node.get("width", 100.0)
        h_val = node.get("height", 40.0)
        widths.append(w_val if isinstance(w_val, float) else float(w_val))
        heights.append(h_val if isinstance(h_val, float) else float(h_val))
        raw_lc = node.get("layer_constraint")
        if raw_lc is None:
            raw_lc = node.get("layerConstraint")
        if raw_lc is None:
            constraints.append(0)
        else:
            lc = LayerConstraint.parse(raw_lc)
            constraints.append(int(lc))
            if lc is not LayerConstraint.NONE:
                has_constraints = True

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

    has_any_label = bool(label_sizes)
    label_gaps: list[tuple[float, float]] = []

    vertical = effective_opts.direction in (Direction.DOWN, Direction.UP)
    xs, ys, bend_start, bend_len, bend_x, bend_y, total_w, total_h = run_layout_flat(
        widths,
        heights,
        edge_src,
        edge_tgt,
        effective_opts,
        parallel=parallel,
        constraints=constraints if has_constraints else None,
        label_sizes=(
            (
                [label_sizes.get(i, (0.0, 0.0))[0] for i in range(len(edge_ids))],
                [label_sizes.get(i, (0.0, 0.0))[1] for i in range(len(edge_ids))],
            )
            if has_any_label
            else None
        ),
        label_gaps=label_gaps,
        ports=edge_port_specs(
            nodes,
            edges,
            list(zip(edge_src, edge_tgt, strict=True)),
            list(zip(widths, heights, strict=True)),
        ),
        previous=(
            _previous_middles(previous, idx_to_str, vertical=vertical)
            if previous is not None
            else None
        ),
    )

    pinned: dict[str, tuple[float, float]] = (
        {str(k): (float(v[0]), float(v[1])) for k, v in initial_positions.items()}
        if initial_positions
        else {}
    )
    fixed: frozenset[str] = frozenset(str(x) for x in fixed_ids) if fixed_ids else frozenset()
    has_fixed = bool(fixed and pinned)

    ox, oy = offset
    has_offset = ox != 0.0 or oy != 0.0
    positioned_nodes: list[dict[str, Any]] = []
    ports_by_node: dict[str, dict[str, PositionedPort]] = {}
    for idx, nid_str in enumerate(idx_to_str):
        if has_fixed and nid_str in fixed and nid_str in pinned:
            px, py = pinned[nid_str]
        elif has_offset:
            px, py = xs[idx] + ox, ys[idx] + oy
        else:
            px, py = xs[idx], ys[idx]

        node_out: dict[str, Any] = {
            "id": nid_str,
            "x": px,
            "y": py,
            "width": widths[idx],
            "height": heights[idx],
        }
        raw_ports = nodes[idx].get("ports")
        if raw_ports:
            resolved_ports = resolve_node_ports(px, py, widths[idx], heights[idx], raw_ports)
            ports_by_node[nid_str] = {p.id: p for p in resolved_ports}
            node_out["ports"] = [
                {"id": p.id, "side": str(p.side), "x": p.x, "y": p.y} for p in resolved_ports
            ]
        positioned_nodes.append(node_out)

    has_ports = bool(ports_by_node)
    if not has_ports and not has_any_label:
        # Ultra-fast path for plain graphs (no explicit ports or edge labels).
        if has_offset:
            positioned_edges = [
                {
                    "id": edge_ids[idx],
                    "source": idx_to_str[edge_src[idx]],
                    "target": idx_to_str[edge_tgt[idx]],
                    "bends": [
                        (bend_x[j] + ox, bend_y[j] + oy)
                        for j in range(bend_start[idx], bend_start[idx] + bend_len[idx])
                    ],
                }
                for idx in range(len(edge_ids))
            ]
        else:
            positioned_edges = [
                {
                    "id": edge_ids[idx],
                    "source": idx_to_str[edge_src[idx]],
                    "target": idx_to_str[edge_tgt[idx]],
                    "bends": [
                        (bend_x[j], bend_y[j])
                        for j in range(bend_start[idx], bend_start[idx] + bend_len[idx])
                    ],
                }
                for idx in range(len(edge_ids))
            ]
        return {
            "nodes": positioned_nodes,
            "edges": positioned_edges,
            "width": total_w,
            "height": total_h,
        }

    label_obstacles: list[tuple[float, float, float, float]] | None = None
    node_center_by_id: dict[str, tuple[float, float]] | None = None
    positioned_edges = []
    for idx, eid in enumerate(edge_ids):
        start = bend_start[idx]
        length = bend_len[idx]
        bends = [(bend_x[j] + ox, bend_y[j] + oy) for j in range(start, start + length)]
        src_id = idx_to_str[edge_src[idx]]
        tgt_id = idx_to_str[edge_tgt[idx]]

        raw_edge = edges[idx]
        edge_out: dict[str, Any] = {
            "id": eid,
            "source": src_id,
            "target": tgt_id,
            "bends": bends,
        }
        src_pt: tuple[float, float] | None = None
        tgt_pt: tuple[float, float] | None = None
        if has_ports:
            sp_id, tp_id = edge_port_ids(raw_edge)
            src_port = ports_by_node.get(src_id, {}).get(str(sp_id)) if sp_id is not None else None
            tgt_port = ports_by_node.get(tgt_id, {}).get(str(tp_id)) if tp_id is not None else None
            if src_port is not None or tgt_port is not None:
                bends, src_pt, tgt_pt = attach_port_anchors(bends, src_port, tgt_port)
                edge_out["bends"] = bends
                if src_pt is not None:
                    edge_out["source_point"] = src_pt
                if tgt_pt is not None:
                    edge_out["target_point"] = tgt_pt

        if idx in label_sizes:
            if label_obstacles is None or node_center_by_id is None:
                label_obstacles = [
                    (float(n["x"]), float(n["y"]), float(n["width"]), float(n["height"]))
                    for n in positioned_nodes
                ]
                node_center_by_id = {
                    str(n["id"]): (
                        float(n["x"]) + float(n["width"]) * 0.5,
                        float(n["y"]) + float(n["height"]) * 0.5,
                    )
                    for n in positioned_nodes
                }
            lw, lh = label_sizes[idx]
            start_pt = src_pt if src_pt is not None else node_center_by_id[src_id]
            end_pt = tgt_pt if tgt_pt is not None else node_center_by_id[tgt_id]
            polyline: list[tuple[float, float]] = [start_pt, *bends, end_pt]
            gap: tuple[float, float] | None = None
            lo, hi = label_gaps[idx]
            # A pinned node was moved after layout, so the gap no longer describes its edges.
            moved = has_fixed and any(i in fixed and i in pinned for i in (src_id, tgt_id))
            if hi > lo and not moved:
                shift = oy if vertical else ox
                gap = (lo + shift, hi + shift)
            placed: EdgeLabelBox = place_edge_label(
                polyline, lw, lh, label_obstacles, vertical=vertical, gap=gap
            )
            label_obstacles.append((placed.x, placed.y, placed.width, placed.height))
            text = label_text(raw_edge.get("label"))
            if text is not None:
                edge_out["label"] = text
            edge_out["label_position"] = {
                "x": placed.x,
                "y": placed.y,
                "width": placed.width,
                "height": placed.height,
                "cx": placed.cx,
                "cy": placed.cy,
            }
        positioned_edges.append(edge_out)

    if label_sizes:
        padding = effective_opts.padding
        if not (math.isfinite(padding) and padding >= 0.0):
            padding = 12.0
        total_w, total_h = _cover_labels(
            positioned_nodes,
            positioned_edges,
            (total_w, total_h),
            offset,
            padding,
            # Pinned nodes have to stay where the caller put them.
            may_shift=not has_fixed,
        )

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": total_w,
        "height": total_h,
    }


def _cover_labels(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    size: tuple[float, float],
    offset: tuple[float, float],
    padding: float,
    *,
    may_shift: bool,
) -> tuple[float, float]:
    """Return the canvas size that holds every label with ``padding`` around it.

    A label closer than ``padding`` to the left or top edge moves the whole result, in place.
    """
    boxes = [e["label_position"] for e in edges if "label_position" in e]
    ox, oy = offset
    dx = dy = 0.0
    if may_shift:
        dx = max(0.0, padding - (min(b["x"] for b in boxes) - ox))
        dy = max(0.0, padding - (min(b["y"] for b in boxes) - oy))

    if dx or dy:

        def move(point: tuple[float, float]) -> tuple[float, float]:
            return point[0] + dx, point[1] + dy

        for node in nodes:
            node["x"] += dx
            node["y"] += dy
            for port in node.get("ports", ()):
                port["x"] += dx
                port["y"] += dy
        for edge in edges:
            edge["bends"] = [move(p) for p in edge["bends"]]
            for key in ("source_point", "target_point"):
                if key in edge:
                    edge[key] = move(edge[key])
        for box in boxes:
            box["x"] += dx
            box["y"] += dy
            box["cx"] += dx
            box["cy"] += dy

    right = max(b["x"] + b["width"] for b in boxes) - ox
    bottom = max(b["y"] + b["height"] for b in boxes) - oy
    return max(size[0] + dx, right + padding), max(size[1] + dy, bottom + padding)
